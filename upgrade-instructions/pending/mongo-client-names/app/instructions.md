---
changes:
  - id: mongo-client-names
    summary: |
      On MongoDB, `db.orm` goes by model name (`db.orm.users` is now `db.orm.User`), the query builder is `db.mql`, and `db.query(plan)` runs a plan. `from(...)` and `db.raw.collection(...)` take a collection's name, and no longer a name from the contract's `roots`. Most old code stops compiling. In some projects an old name still compiles and reaches another model or collection, also to update and delete.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
      matches:
        - '@prisma/orm-mongo/(?:runtime|static|orm|query-builder)\b'
        - '\borm\s*\??\s*\.\s*[A-Za-z_$]'
        - '\borm\s*(?:\?\.)?\s*\['
        - '\[\s*["'']orm["'']\s*\]'
        - '\bMongoOrmClient\b'
        - '\{[^}]*\}\s*=\s*[^;]*\borm\b'
        - '\bquery\s*\.\s*(?:from|rawCommand)\b'
        - '\braw\s*\.\s*collection\s*\('
        - '\.lookup\s*\('
        - '\broots\b'
---

## `mongo-client-names`

This applies only to a project that uses `@prisma/orm-mongo`. The client now has the names of the PostgreSQL client. For a model `User` stored in the collection `users`:

| | Before | Now |
| --- | --- | --- |
| The ORM | `db.orm.users` | `db.orm.User` |
| Building a plan | `db.query.from('users')` | `db.mql.from('users')` |
| Running a plan | `(await db.runtime()).query(plan)` | `db.query(plan)` |

**The type checker doesn't find every call that has to change.** An old name can now belong to another model or another collection. The call then compiles, and reads, updates or deletes other data. So look for the old names yourself, as step 3 says.

No hash in the contract changes, so there is nothing to migrate or to sign. Migrations that you have apply unchanged. Leave the contracts under `migrations/snapshots` as they are.

### 1. Before you upgrade, list the old names

The old names are the keys of `roots`, each with its `model`:

- **`mongo()` gets a `contract.json`:** they are in that file.
- **`mongo()` gets a contract written in TypeScript:** they are in its `roots`. If it sets none, they are the names of the collections. The name of a collection that stores several models reaches the one that stands last in `models`.

Write down three things for each: the old name, the model, and the collection of the model. What becomes of the old name depends on where it is used:

| Used for | Becomes | Unless |
| --- | --- | --- |
| `db.orm` | the model's name, as the contract writes it | a TypeScript contract sets `roots`: then it stays |
| `from(...)`, also inside `lookup(...)`, and `db.raw.collection(...)` | the name of the model's collection | nothing sets `roots`: then it is the same already |

**Mark the old names that now mean something else:**

- For `db.orm`: a name that another model has. If a model `Person` is stored in the collection `users`, beside a model `users`, `db.orm.users` was `Person` and is now `users`. If `Event` and `Log` are both stored in the collection `Event`, `db.orm.Event` was `Log`, and is now `Event`.
- For `from(...)` and `db.raw.collection(...)`: a name that is another model's collection. With `Admin` stored in `admins`, `Customer` in `customers`, and `roots: { customers: 'Admin' }`, running `db.raw.collection('customers').deleteMany({}).build()` deleted the admins. It now deletes the customers.

### 2. Upgrade

Upgrade the packages, then run `prisma contract emit` if the project emits its contract. Until then, the old `contract.json` loads, and `db.orm` keeps its old names. If `mongo()` gets a contract written in TypeScript, the upgrade itself changes them, unless it sets `roots`.

### 3. Replace the old names, the marked ones first

**Search all code for each old name itself,** as a word, and not only for `db.orm.`. Include JavaScript, tests and scripts. Some uses don't have `db.orm`, `from` or `raw` beside them:

- **The name is passed on.** `count(db, 'orders')` is such a use if the function calls `db.raw.collection(name)`. For each function that calls `from(...)`, `db.raw.collection(...)` or `db.orm[...]` with a variable, go through all its callers. Also look for names in tables and in configuration.
- **A part of `db.orm` is passed on,** as in `(companies: Pick<Db['orm'], 'Account'>) => companies.Account.where(...)`, or `MongoOrmClient<Contract>['Account']`.

Replace each use by the table in step 1. A string that was used for both rows of the table can need two values now, one for `db.orm[name]` and one for `from(name)`.

For a parameter that takes a collection's name, use the type `CollectionName<Db['contract']>`, with `CollectionName` from `@prisma/orm-mongo/contract-types`, in place of `keyof Contract['roots']`.

### 4. Rename the query builder

- `db.query.from(...)` and `db.query.rawCommand(...)` become `db.mql.from(...)` and `db.mql.rawCommand(...)`.
- `query` of `mongoStatic(...)` becomes `mql`. `mongoQuery(...)` keeps its name.
- Look at every place that takes the builder out of the client: `const { query } = db`, `const { query } = mongo(...)`, `{ query: db.query }`, `Db['query']`. They still compile, but `query` now runs a plan. Take `mql` instead.

`(await db.runtime()).query(plan)` still works, and `db.query(plan)` does the same. A prepared statement still needs `await db.runtime()`: passing `db` compiles, and throws.

### 5. Run the type checker until it reports nothing

Run it again after step 4, because it reports a wrong collection name only when the call before it is right. Don't take an error away by choosing a name that compiles: use the list from step 1. If it reports only a field, the call can still have reached another model.

### 6. Look at these cases

**Two models are stored in one collection** (`@@map`, or `collection` in TypeScript). Variants of one model don't count, and neither do embedded models.

- Both are now in `db.orm`. **Nothing in a document says to which of them it belongs, so each of the two reads, updates and deletes the documents of both.** `db.orm.Cat.where(all()).deleteAll()` also deletes every dog.
- `from(...)` on this collection throws `ORM.OPERATION_UNSUPPORTED`, also inside `lookup(...)`, and often compiles. Before, it used the fields of the last model. Replace every such call:
  - with `db.orm`, whose rows have the names of the fields, so `id` where `from(...)` gave `_id`;
  - or with `db.raw.collection(...)`. Its rows have no type, and a field that a document doesn't have is missing, where `from(...)` gave `null`;
  - for a join, with `.pipe(new MongoLookupStage({ from, localField, foreignField, as }))`, from `@prisma/orm-mongo/query-ast/execution`.

**Code goes through `Object.keys(db.orm)` or `Object.keys(contract.roots)`.** Unless a TypeScript contract sets `roots`, it now gets the names of the models. If it needs collections, for example to empty them with the driver, use `Object.keys(db.contract.storage.namespaces.unbound.entries.collection)`. If it reads through `db.orm[name]`, it now reads a collection with two models twice.

**A `migration.ts` uses the builder or a name from `roots`.** Rename in it as above, so that it compiles. **Don't run it again if a database has applied the migration.** `db migrate` uses `ops.json`. Running the file writes this anew, and with another hash if the migration reads with the query builder, because `ops.json` no longer holds the shape of its rows. For a collection with two models, use `rawAggregate` and `rawUpdateMany`, which need no builder:

```ts
import { dataTransform, rawAggregate, rawUpdateMany } from '@prisma/orm-mongo/migration';

dataTransform('louder', {
  check: { source: () => rawAggregate('animals', [{ $match: { bark: 'loud' } }, { $limit: 1 }]) },
  run: () => rawUpdateMany('animals', { bark: 'loud' }, { $set: { bark: 'LOUD' } }),
});
```

**`roots` in TypeScript names a model without a collection, or one with an `owner`.** An old `contract.json` with such a root still loads, and `db.orm` serves it as before. `from(...)` throws, and so does `db.raw.collection(...)` for a model without a collection. A new `contract emit` refuses the root. The entry `mongo-embedded-model-ownership`, in this same guide, says how to choose the collection.

### 7. Deploy the packages, the contract and the code together
