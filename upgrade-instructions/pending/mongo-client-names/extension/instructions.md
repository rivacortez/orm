---
changes:
  - id: mongo-client-names
    summary: |
      On the MongoDB client, `db.orm` goes by model name, `db.mql` builds plans, and `db.query(plan)` and `db.execute(plan)` run them. `from(...)` of the query builder and `raw.collection(...)` take the names of collections, and don't read the contract's `roots`.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,mjs,cjs}"
      matches:
        - '\bquery\s*\.\s*(?:from|rawCommand)\b'
        - '\{[^}]*\bquery\b[^}]*\}\s*='
        - '\bMongoOrmClient\b'
        - '\[\s*["'']orm["'']\s*\]'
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

This applies only to an extension that supports MongoDB. For a model `User` stored in the collection `users`, `db.orm.users` is now `db.orm.User`, `db.query.from('users')` is `db.mql.from('users')`, and `db.query(plan)` runs a plan.

**These changes still compile, and then use other data or throw:**

- **The keys of `contract.roots` are the names of the models,** and no longer of the collections. A contract that an earlier release emitted still has the collections there, and one whose author set `roots` has other names. To list the collections, read `contract.storage.namespaces.unbound.entries.collection`. To find the collection of a model, read its `storage.collection`.
- **`mongoQuery(...).from(name)`, `from(name)` inside `lookup`, and `mongoRaw(...).collection(name)` take a collection's name.** A key of `roots` can also be the name of another model's collection, and the call then uses this one, also to update and delete. Look at every caller that passes the name on, also as a string.
- **If two models are stored in one collection,** both are in `contract.roots` and in `mongoOrm(...)`. Each of them reads, updates and deletes the documents of both, and a loop over the roots reads them twice. `from(...)` throws `ORM.OPERATION_UNSUPPORTED` for this collection: use `mongoRaw(...).collection(name)`, or in a migration `rawAggregate(...)` and `rawUpdateMany(...)`.
- **`query` of a client runs a plan.** Code that takes the builder out of it, such as `const { query } = db`, takes `mql` instead.

**The rest is reported by the type checker, or changes only an error:**

- `mongoOrm(...)` has the keys of `contract.roots`: `orm.User`, where it was `orm.users`.
- `query` of `mongoStatic(...)` is `mql`. `mongoQuery(...)` keeps its name.
- For a collection's name, use the type `CollectionName<TContract>` from `@prisma/orm-family-mongo/contract`. `LookupResult`, `LookupBuilder` and `LookupBuilderWithKey` take such a name as a type parameter, and `ModelOf` as its second, where they took the name of a root.
- An unknown name throws `ORM.COLLECTION_UNKNOWN` with `collection`, where it threw `ORM.MODEL_UNKNOWN` with `root`.

An extension's own contract gets the new names in `roots` when it is next emitted. No hash changes, so its migrations stay as they are. Don't run their `migration.ts` again for this.
