---
changes:
  - id: mongo-client-names
    summary: |
      On the MongoDB client, `db.orm` goes by model name, `db.mql` builds plans, and `db.query(plan)` and `db.execute(plan)` run them. `from(...)` of the query builder and `raw.collection(...)` take the names of collections, and don't read the contract's `roots`.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,mjs,cjs}"
      matches:
        - '\bquery\s*\.\s*(?:from|rawCommand)\b'
        - '\bmongoStatic\s*[<(]'
        - '\bmongoQuery\s*[<(]'
        - '\bmongoRaw\s*[<(]'
        - '\bmongoOrm\s*[<(]'
        - '\braw\s*\.\s*collection\s*\('
        - '\broots\b'
        - '\bLookup(?:Result|Builder|BuilderWithKey)\b'
        - '\bModelOf\b'
---

## `mongo-client-names`

This applies only to an extension that supports MongoDB. **The first three points can still compile and mean something else.**

- **The keys of `contract.roots` are the names of the models,** and no longer of the collections. A contract that an earlier release emitted still has the names of the collections there, and one whose author set `roots` has other names. To list the collections, read `contract.storage.namespaces.unbound.entries.collection`. To find the collection of a model, read its `storage.collection`.
- **`mongoQuery(...).from(name)`, `from(name)` inside `lookup`, and `mongoRaw(...).collection(name)` take a collection's name,** and not a key of `roots`. A key of `roots` can also be the name of another model's collection, and the call then uses this one, also to update and delete. An unknown name throws `ORM.COLLECTION_UNKNOWN` with `collection`, where it threw `ORM.MODEL_UNKNOWN` with `root`.
- **`from` throws `ORM.OPERATION_UNSUPPORTED` for a collection that stores several root models,** because nothing in its documents tells the models apart. Use `rawCommand(...)`, or `mongoRaw(...).collection(name)`.
- **`mongoOrm(...)` has the keys of `contract.roots`:** `orm.User`, where it was `orm.users`. If two models are stored in one collection, each of them reads, updates and deletes the documents of both.
- **`query` of `mongoStatic(...)` and of a client is now `mql`.** `db.query(plan)` and `db.execute(plan)` run a plan.
- **The types of a lookup name the collection.** `LookupResult`, `LookupBuilder` and `LookupBuilderWithKey` take a collection's name as a type parameter, and `ModelOf` as its second, where they took the name of a root.

An extension's own contract gets the new names in `roots` when it is next emitted. No hash changes, so its migrations stay as they are.
