/// <reference path="../pb_data/types.d.ts" />

// Key data_resep pindah dari id penerimaan_gudang_items ke id stok_subunit
// supaya stok bisa dikembalikan ke baris yang tepat saat data berobat dihapus.
// Data lama dipetakan lewat subunit + item (utamakan baris stok yang aktif).
migrate((app) => {
  const catatan = app.findRecordsByFilter("data_berobat", "id != ''", "created", 0, 0)
  for (const rec of catatan) {
    let resep = []
    try {
      resep = JSON.parse(rec.getString("data_resep") || "[]")
    } catch (err) {
      continue
    }
    if (!Array.isArray(resep)) continue

    const hasil = []
    let berubah = false
    for (const entry of resep) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
        hasil.push(entry)
        continue
      }
      const keys = Object.keys(entry)
      if (keys.length !== 1) {
        hasil.push(entry)
        continue
      }
      const key = keys[0]

      // sudah memakai id stok_subunit -> biarkan
      let sudahBarisStok = true
      try {
        app.findRecordById("stok_subunit", key)
      } catch (err) {
        sudahBarisStok = false
      }
      if (sudahBarisStok) {
        hasil.push(entry)
        continue
      }

      let rows = []
      try {
        rows = app.findRecordsByFilter(
          "stok_subunit",
          "subunit = {:subunit} && item = {:item}",
          "created",
          0,
          0,
          { subunit: rec.get("subunit"), item: key }
        )
      } catch (err) {
        rows = []
      }
      if (rows.length === 0) {
        hasil.push(entry)
        continue
      }
      let pilih = rows[0]
      for (const row of rows) {
        if (row.get("is_active") === true) {
          pilih = row
          break
        }
      }
      const baru = {}
      baru[pilih.id] = entry[key]
      hasil.push(baru)
      berubah = true
    }

    if (berubah) {
      rec.set("data_resep", hasil)
      app.save(rec)
    }
  }
}, (app) => {
  // tidak bisa dibalik dengan aman: id stok_subunit tidak menyimpan id item lama
})
