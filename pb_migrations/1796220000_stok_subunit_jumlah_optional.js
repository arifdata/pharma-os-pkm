/// <reference path="../pb_data/types.d.ts" />

// Resep memotong stok_subunit sampai habis (jumlah = 0). PocketBase menolak
// nilai 0 untuk field number yang required ("Cannot be blank"), jadi kolom ini
// dibuat opsional — baris habis tetap tersimpan dengan is_active = false.
migrate((app) => {
  const collection = app.findCollectionByNameOrId("stok_subunit")
  const field = collection.fields.getByName("jumlah")
  field.required = false
  app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("stok_subunit")
  const field = collection.fields.getByName("jumlah")
  field.required = true
  app.save(collection)
})
