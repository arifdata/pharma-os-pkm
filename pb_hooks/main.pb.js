/// <reference path="../pb_data/types.d.ts" />

routerAdd("GET", "/{path...}", $apis.static(`${__hooks}/../pb_public`, false))

// Catatan: setiap handler hook dieksekusi di VM goja terpisah, jadi helper
// tidak bisa didefinisikan di scope file — harus di dalam handler masing-masing.

/**
 * no_batch selalu disimpan lowercase (trim dulu), termasuk untuk save internal
 * ($app.save). Model hook dipakai supaya semua jalur tulis kena.
 */
onRecordCreate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  e.record.set("no_batch", lower(e.record.get("no_batch")))
  e.next()
}, "penerimaan_gudang_items")

onRecordUpdate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  e.record.set("no_batch", lower(e.record.get("no_batch")))
  e.next()
}, "penerimaan_gudang_items")

/**
 * data_pasien: nomor_kartu, nama_pasien, alamat, nomor_telepon selalu
 * lowercase (trim dulu). Model hook dipakai supaya semua jalur tulis kena,
 * termasuk save internal ($app.save).
 */
onRecordCreate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  const fields = ["nomor_kartu", "nama_pasien", "alamat", "nomor_telepon"]
  for (const field of fields) {
    e.record.set(field, lower(e.record.get(field)))
  }
  e.next()
}, "data_pasien")

onRecordUpdate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  const fields = ["nomor_kartu", "nama_pasien", "alamat", "nomor_telepon"]
  for (const field of fields) {
    e.record.set(field, lower(e.record.get(field)))
  }
  e.next()
}, "data_pasien")

/**
 * data_peresep: nama_peresep selalu lowercase (trim dulu), termasuk save internal.
 */
onRecordCreate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  e.record.set("nama_peresep", lower(e.record.get("nama_peresep")))
  e.next()
}, "data_peresep")

onRecordUpdate((e) => {
  const lower = (v) => (v === null || v === undefined ? "" : String(v).trim().toLowerCase())
  e.record.set("nama_peresep", lower(e.record.get("nama_peresep")))
  e.next()
}, "data_peresep")

/**
 * Setiap item penerimaan gudang = satu baris stok_gudang baru, dan baris baru
 * aktif selama jumlahnya > 0. Tidak ada penggabungan jumlah, walau no_batch sama.
 */
onRecordCreate((e) => {
  const jumlah = e.record.get("jumlah") || 0
  e.record.set("is_active", jumlah > 0)
  e.next()
}, "stok_gudang")

/**
 * Stok habis (jumlah <= 0) otomatis dinonaktifkan supaya tidak muncul lagi di
 * daftar stok gudang. Model hook dipakai supaya jalur potong stok di hook
 * distribusi ($app.save) juga kena.
 */
onRecordUpdate((e) => {
  const jumlah = e.record.get("jumlah") || 0
  if (!(jumlah > 0)) {
    e.record.set("is_active", false)
  }
  e.next()
}, "stok_gudang")

/**
 * Distribusi gudang (satu request = satu baris distribusi_item_gudang):
 * 1. potong jumlah pada stok_gudang aktif milik item tersebut
 * 2. catat distribusi_item_gudang
 * 3. bila subunit tujuan is_active = true, catat baris baru di stok_subunit
 *    (is_active = true, satu baris per distribusi — sama seperti stok_gudang)
 */
onRecordCreateRequest((e) => {
  const record = e.record
  const itemId = record.get("item")
  const jumlah = record.get("jumlah") || 0

  if (!(jumlah > 0)) {
    throw new BadRequestError("Jumlah distribusi harus lebih dari 0.")
  }

  let stok = null
  try {
    stok = $app.findFirstRecordByFilter(
      "stok_gudang",
      "is_active = true && item = {:item}",
      { item: itemId }
    )
  } catch (err) {
    stok = null
  }
  if (!stok) {
    throw new BadRequestError("Stok gudang aktif untuk item ini tidak ditemukan.")
  }

  const tersedia = stok.get("jumlah") || 0
  if (jumlah > tersedia) {
    throw new BadRequestError(`Jumlah melebihi stok tersedia (${tersedia}).`)
  }

  stok.set("jumlah", tersedia - jumlah)
  $app.save(stok)

  e.next()

  // stok_subunit hanya dicatat bila subunit tujuan aktif
  let subunit = null
  try {
    subunit = $app.findRecordById("subunits", record.get("tujuan"))
  } catch (err) {
    subunit = null
  }
  if (subunit && subunit.get("is_active") === true) {
    const stokSubunit = new Record($app.findCollectionByNameOrId("stok_subunit"))
    stokSubunit.set("subunit", subunit.id)
    stokSubunit.set("item", itemId)
    stokSubunit.set("jumlah", jumlah)
    stokSubunit.set("is_active", true)
    $app.save(stokSubunit)
  }
}, "distribusi_item_gudang")

/**
 * Resep pada data_berobat memotong stok_subunit secara atomik.
 *
 * Bentuk data_resep: [{ "<id penerimaan_gudang_items>": [jumlah, "signa"] }, ...]
 * - hanya baris stok_subunit aktif milik subunit terpilih yang dipakai
 * - stok dipotong FIFO (created terlama dulu); baris yang habis dinonaktifkan
 * - seluruh item divalidasi sebelum stok ditulis, jadi satu item kurang stok
 *   membatalkan semua pemotongan (satu transaksi dengan create data_berobat)
 */
onRecordCreateRequest((e) => {
  const app = e.app
  const record = e.record
  const subunitId = record.get("subunit")

  /** Nama item untuk pesan error (fallback ke id). */
  const namaItem = (itemId) => {
    try {
      const item = app.findRecordById("penerimaan_gudang_items", itemId)
      const bmhpId = item.get("nama_bmhp")
      if (bmhpId) {
        return app.findRecordById("master_bmhp", bmhpId).get("nama_bmhp") || itemId
      }
    } catch (err) {
      // biarkan fallback
    }
    return itemId
  }

  // json field dibaca lewat getString (record.get mengembalikan []byte mentah)
  let raw = null
  try {
    raw = JSON.parse(record.getString("data_resep") || "[]")
  } catch (err) {
    throw new BadRequestError("Format data resep tidak valid.")
  }
  if (!Array.isArray(raw) || raw.length === 0) {
    throw new BadRequestError("Resep minimal berisi satu item.")
  }

  // --- normalisasi + validasi bentuk ---
  const urutan = []
  const resep = {}
  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new BadRequestError("Format data resep tidak valid.")
    }
    const keys = Object.keys(entry)
    if (keys.length !== 1) {
      throw new BadRequestError("Setiap item resep harus berisi tepat satu item.")
    }
    const itemId = String(keys[0]).trim()
    const value = entry[keys[0]]
    if (itemId === "" || !Array.isArray(value) || value.length !== 2) {
      throw new BadRequestError("Format data resep tidak valid.")
    }
    if (resep[itemId] !== undefined) {
      throw new BadRequestError(`Item ${namaItem(itemId)} muncul lebih dari sekali di resep.`)
    }
    const jumlah = Number(value[0])
    const signa = value[1] === null || value[1] === undefined ? "" : String(value[1]).trim()
    if (!(jumlah > 0)) {
      throw new BadRequestError(`Jumlah resep ${namaItem(itemId)} harus lebih dari 0.`)
    }
    if (signa === "") {
      throw new BadRequestError(`Signa resep ${namaItem(itemId)} tidak boleh kosong.`)
    }
    resep[itemId] = { jumlah: jumlah, signa: signa }
    urutan.push(itemId)
  }

  // simpan bentuk ternormalisasi (jumlah numerik, signa ter-trim)
  record.set(
    "data_resep",
    urutan.map((itemId) => {
      const entry = {}
      entry[itemId] = [resep[itemId].jumlah, resep[itemId].signa]
      return entry
    })
  )

  // --- cek ketersediaan seluruh item dulu (tanpa menulis apa pun) ---
  const barisStok = {}
  for (const itemId of urutan) {
    let rows = []
    try {
      rows = app.findRecordsByFilter(
        "stok_subunit",
        "is_active = true && subunit = {:subunit} && item = {:item}",
        "created",
        0,
        0,
        { subunit: subunitId, item: itemId }
      )
    } catch (err) {
      rows = []
    }
    let tersedia = 0
    for (const row of rows) tersedia += Number(row.get("jumlah") || 0)
    if (!(tersedia > 0)) {
      throw new BadRequestError(`Stok subunit ${namaItem(itemId)} kosong.`)
    }
    if (resep[itemId].jumlah > tersedia) {
      throw new BadRequestError(
        `Jumlah resep ${namaItem(itemId)} melebihi stok tersedia (${tersedia}).`
      )
    }
    barisStok[itemId] = rows
  }

  // --- potong stok FIFO ---
  for (const itemId of urutan) {
    let sisa = resep[itemId].jumlah
    for (const row of barisStok[itemId]) {
      if (!(sisa > 0)) break
      const tersedia = Number(row.get("jumlah") || 0)
      if (!(tersedia > 0)) continue
      const pakai = Math.min(tersedia, sisa)
      const baru = tersedia - pakai
      row.set("jumlah", baru)
      if (!(baru > 0)) row.set("is_active", false)
      app.save(row)
      sisa -= pakai
    }
  }

  e.next()
}, "data_berobat")
