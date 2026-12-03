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
 * Bentuk data_resep: [{ "<id stok_subunit>": [jumlah, "signa"] }, ...]
 * - signa opsional; bila kosong disimpan sebagai string kosong
 * - key menunjuk satu baris stok_subunit milik subunit terpilih, sehingga
 *   stok bisa dikembalikan ke baris yang tepat saat data berobat dihapus
 * - seluruh item divalidasi sebelum stok ditulis, jadi satu item kurang stok
 *   membatalkan semua pemotongan (satu transaksi dengan create data_berobat)
 */
onRecordCreateRequest((e) => {
  const app = e.app
  const record = e.record
  const subunitId = record.get("subunit")

  /** Label baris stok (nama item + batch) untuk pesan error. */
  const labelBaris = (stokId) => {
    try {
      const row = app.findRecordById("stok_subunit", stokId)
      const item = app.findRecordById("penerimaan_gudang_items", row.get("item"))
      const bmhpId = item.get("nama_bmhp")
      const nama = bmhpId ? app.findRecordById("master_bmhp", bmhpId).get("nama_bmhp") : ""
      return `${nama || stokId} (batch ${item.get("no_batch") || "-"})`
    } catch (err) {
      return stokId
    }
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
      throw new BadRequestError("Setiap item resep harus berisi tepat satu baris stok.")
    }
    const stokId = String(keys[0]).trim()
    const value = entry[keys[0]]
    if (stokId === "" || !Array.isArray(value) || value.length !== 2) {
      throw new BadRequestError("Format data resep tidak valid.")
    }
    if (resep[stokId] !== undefined) {
      throw new BadRequestError(`Baris stok ${labelBaris(stokId)} muncul lebih dari sekali di resep.`)
    }
    const jumlah = Number(value[0])
    const signa = value[1] === null || value[1] === undefined ? "" : String(value[1]).trim()
    if (!(jumlah > 0)) {
      throw new BadRequestError(`Jumlah resep ${labelBaris(stokId)} harus lebih dari 0.`)
    }
    resep[stokId] = { jumlah: jumlah, signa: signa }
    urutan.push(stokId)
  }

  // simpan bentuk ternormalisasi (jumlah numerik, signa ter-trim)
  record.set(
    "data_resep",
    urutan.map((stokId) => {
      const entry = {}
      entry[stokId] = [resep[stokId].jumlah, resep[stokId].signa]
      return entry
    })
  )

  // --- cek ketersediaan seluruh baris dulu (tanpa menulis apa pun) ---
  const barisStok = {}
  for (const stokId of urutan) {
    let row = null
    try {
      row = app.findRecordById("stok_subunit", stokId)
    } catch (err) {
      row = null
    }
    if (!row) {
      throw new BadRequestError(`Baris stok ${stokId} tidak ditemukan.`)
    }
    if (row.get("subunit") !== subunitId) {
      throw new BadRequestError(`Baris stok ${labelBaris(stokId)} bukan milik subunit yang dipilih.`)
    }
    if (row.get("is_active") !== true) {
      throw new BadRequestError(`Baris stok ${labelBaris(stokId)} sudah tidak aktif.`)
    }
    const tersedia = Number(row.get("jumlah") || 0)
    if (!(tersedia > 0)) {
      throw new BadRequestError(`Stok ${labelBaris(stokId)} kosong.`)
    }
    if (resep[stokId].jumlah > tersedia) {
      throw new BadRequestError(
        `Jumlah resep ${labelBaris(stokId)} melebihi stok tersedia (${tersedia}).`
      )
    }
    barisStok[stokId] = row
  }

  // --- potong stok pada baris yang dituju resep ---
  for (const stokId of urutan) {
    const row = barisStok[stokId]
    const tersedia = Number(row.get("jumlah") || 0)
    const baru = tersedia - resep[stokId].jumlah
    row.set("jumlah", baru)
    if (!(baru > 0)) row.set("is_active", false)
    app.save(row)
  }

  e.next()
}, "data_berobat")

/**
 * Hapus data_berobat mengembalikan stok resep ke baris stok_subunit asalnya.
 *
 * Key data_resep adalah id baris stok, jadi stok kembali ke batch yang sama
 * (bukan ke batch lain milik item yang sama). Baris yang sebelumnya kosong
 * (jumlah 0, is_active false) diaktifkan lagi. Baris yang sudah tidak ada
 * dilewati supaya penghapusan data lama tetap bisa dilakukan.
 */
onRecordDeleteRequest((e) => {
  const app = e.app
  const record = e.record

  let raw = null
  try {
    raw = JSON.parse(record.getString("data_resep") || "[]")
  } catch (err) {
    throw new BadRequestError("Format data resep tidak valid.")
  }
  if (!Array.isArray(raw)) {
    throw new BadRequestError("Format data resep tidak valid.")
  }

  for (const entry of raw) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue
    const keys = Object.keys(entry)
    if (keys.length !== 1) continue
    const stokId = String(keys[0]).trim()
    const value = entry[keys[0]]
    if (stokId === "" || !Array.isArray(value)) continue
    const jumlah = Number(value[0])
    if (!(jumlah > 0)) continue

    let row = null
    try {
      row = app.findRecordById("stok_subunit", stokId)
    } catch (err) {
      row = null
    }
    // baris stok sudah dihapus: tidak ada tempat mengembalikan stok
    if (!row) continue

    row.set("jumlah", Number(row.get("jumlah") || 0) + jumlah)
    row.set("is_active", true)
    app.save(row)
  }

  e.next()
}, "data_berobat")
