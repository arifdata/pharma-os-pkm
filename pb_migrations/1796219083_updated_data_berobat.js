/// <reference path="../pb_data/types.d.ts" />
migrate((app) => {
  const collection = app.findCollectionByNameOrId("pbc_1785047771")

  // update field
  collection.fields.addAt(4, new Field({
    "cascadeDelete": false,
    "collectionId": "pbc_1109953735",
    "help": "",
    "hidden": false,
    "id": "relation1640134762",
    "maxSelect": 10,
    "minSelect": 0,
    "name": "diagnosa",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "relation"
  }))

  return app.save(collection)
}, (app) => {
  const collection = app.findCollectionByNameOrId("pbc_1785047771")

  // update field
  collection.fields.addAt(4, new Field({
    "cascadeDelete": false,
    "collectionId": "pbc_1109953735",
    "help": "",
    "hidden": false,
    "id": "relation1640134762",
    "maxSelect": 0,
    "minSelect": 0,
    "name": "diagnosa",
    "presentable": false,
    "required": false,
    "system": false,
    "type": "relation"
  }))

  return app.save(collection)
})
