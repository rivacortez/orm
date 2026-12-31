---
changes:
  - id: mongo-orm-goes-by-model-name
    summary: |
      On MongoDB, `db.orm` goes by model name: `db.orm.users` is now `db.orm.User`. A project meets this at its next `prisma contract emit`, or at once if it passes a contract written in TypeScript to `mongo()`. A TypeScript contract that sets `roots` keeps its names. In some projects an old name still compiles and reaches another model.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
      matches:
        - '\borm\s*\??\s*\.\s*[A-Za-z_$]'
        - '\borm\s*(?:\?\.)?\s*\['
        - '\{[^}]*\}\s*=\s*[^;]*\borm\b'
        - '\bmongoOrm\s*[<(]'
        - '\.roots\b'
  - id: mongo-from-takes-a-collection-name
    summary: |
      On MongoDB, `from(...)` in the query builder and in `lookup`, and `db.raw.collection(...)`, take a collection's name in the database, and no longer a name from the contract's `roots`. In a project whose TypeScript contract sets `roots`, some calls still compile and use another collection. `from(...)` throws for a collection that stores several root models, and this compiles, too.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
      matches:
        - '\braw\s*\.\s*collection\s*\('
        - '\bquery\s*\.\s*from\b'
        - '\bmongoQuery\s*[<(]'
        - '\.lookup\s*\('
  - id: mongo-query-builder-is-mql
    summary: |
      On MongoDB, the query builder is `db.mql`. `db.query(plan)` and `db.execute(plan)` run a plan.
    detection:
      glob: "**/*.{ts,tsx,mts,cts,js,jsx,mjs,cjs}"
      matches:
        - '\bquery\s*\.\s*(?:from|rawCommand)\b'
        - '\bmongoStatic\s*[<(]'
        - '@prisma/orm-mongo/runtime'
---

This applies only to a project that uses `@prisma/orm-mongo`. The client now has the names of the PostgreSQL client. For a model `User` stored in the collection `users`:

| | Before | Now |
| --- | --- | --- |
| The ORM | `db.orm.users` | `db.orm.User` |
| Building a plan | `db.query.from('users')` | `db.mql.from('users')` |
| Running a plan | `(await db.runtime()).query(plan)` | `db.query(plan)` |

If two models are stored in one collection, both are now in `db.orm`, where only the last one was. **Nothing in a document says to which of them it belongs, so each of the two reads, updates and deletes the documents of both.** `db.orm.Cat.where(all()).deleteAll()` also deletes every dog.

## Do it in this order

1. **Before you upgrade, write down the old names in `db.orm`, and the model that each one reached.** They are the keys of `roots` in the `contract.json` that the application uses now, each with its `model`. Without a `contract.json`, when `mongo()` gets a contract written in TypeScript, they are in its `roots`. If it sets none, they are the names of the collections. If several models are stored in one collection, its name reaches the one that stands last in `models`.
2. **Find the calls that will still compile and mean something else,** as the next section says.
3. **Upgrade the packages, then run `prisma contract emit`,** if the project emits its contract. This changes the names in `db.orm`. If `mongo()` gets a contract written in TypeScript, the upgrade itself changes them.
4. **Change the calls from step 2 first,** and then what the type checker reports.
5. **Deploy the packages, the emitted contract and the code together.**

There is nothing to migrate or to sign for the new names, because no hash in the contract changes. Leave the contracts under `migrations/snapshots` as they are. Migrations that you have already apply unchanged.

## Code that still compiles and means something else

The type checker doesn't report these calls, or it reports only a field that the other model doesn't have. **Such an error says nothing about the model or the collection being another one.** So look for the calls yourself.

### `db.orm.<name>` is now another model

If the contract has a model with the same name as an old name in `db.orm`, and the old name reached another model, it now reaches the model with this name. There are two ways to get there:

- **A model has the name of another model's collection.** A model `users` stands beside a model `Person` that is stored in the collection `users`. `db.orm.users` was `Person`, and is now the model `users`. Write `db.orm.Person`.
- **Two models are stored in one collection, which has the name of one of them.** `Event` is stored in the collection `Event`, and so is `Log`. `db.orm.Event` was `Log`, if `Log` stands last. It is now `Event`. Write `db.orm.Log`.

Go through the list from step 1 and find each such name. Change every use of it by hand.

A TypeScript contract that sets `roots` keeps the names that it sets, so this doesn't concern it.

### A name from `roots` in `from(...)` or `db.raw.collection(...)`

This concerns only a contract written in TypeScript that sets `roots`. A Prisma schema can't.

`from(...)`, also inside `lookup(...)` and in `mongoQuery(...)`, and `db.raw.collection(...)` took a name from `roots`. They now take a collection's name in the database. **If a name in `roots` is also the name of another model's collection, the call compiles and uses that collection.** For example, `Admin` is stored in `admins`, `Customer` in `customers`, and the contract has `roots: { customers: 'Admin' }`. Running `db.raw.collection('customers').deleteMany({}).build()` deleted the admins. It now deletes the customers. Write `'admins'`.

Replace every name from `roots` in these calls with the name of the collection of its model, and not only those that the type checker reports. It reports a name that is no collection, which also throws `ORM.COLLECTION_UNKNOWN`.

### `from(...)` on a collection that stores several models

`from(...)`, also inside `lookup(...)`, throws `ORM.OPERATION_UNSUPPORTED` for a collection that stores several root models, which are models that are neither variants nor embedded. Before, it used the fields of one of them. The call still compiles, unless the code uses a field that only some of the models have. So look in the contract for collections that several models are stored in (`@@map`, or `collection` in TypeScript), and replace each `from(...)` on one of them:

- Use `db.orm`. It doesn't separate the models either: each of them reads, updates and deletes the documents of all, unless your filter tells them apart.
- For a command, use `db.raw.collection(...)`, which takes such a collection. Its rows have no type.
- For a join, add the stage yourself: `.pipe(new MongoLookupStage({ from, localField, foreignField, as }))`, with `MongoLookupStage` from `@prisma/orm-mongo/query-ast/execution`.

### Code that passes `db.query` on

A helper that returns `{ query: db.query }`, or a variable set to `db.query`, still compiles. It held the builder, and now holds the function that runs a plan. The type checker reports a later `query.from(...)` only where it knows the type, so not in JavaScript or behind `any`. Look at every `db.query` that isn't followed by `(` or `.`, and pass `db.mql` instead.

### Code that reads the names in `roots`

`Object.keys(contract.roots)` and `Object.keys(db.orm)` usually gave the names of the collections, and now give those of the models. Code that passes them to the driver, for example to empty every collection between tests, then works on collections that don't exist. Use `Object.keys(contract.storage.namespaces.unbound.entries.collection)`, which is every collection of the contract.

### An old `migration.ts` that you run again

Applying a migration uses the operations recorded in its `ops.json`, so nothing changes there. Running its `migration.ts` writes `ops.json` anew. If you do that, and `mongoQuery(...).from(...)` or `raw.collection(...)` in it has a name from `roots`, first replace the name as described above. Then compare `ops.json` with the committed one. It has to come out the same.

For a collection that stores several models, `from(...)` throws, and `ops.json` stays as it is. Leave this migration alone if it has been applied to every database. If the type checker reports its `migration.ts`, or if you still have to change it, use `rawCommand(...)`:

```ts
import { AggregateCommand, MongoFieldFilter, MongoMatchStage } from '@prisma/orm-mongo/query-ast/execution';

// Before: query.from('animals').match((f) => f.bark.eq('loud')).build()
query.rawCommand(new AggregateCommand('animals', [new MongoMatchStage(MongoFieldFilter.eq('bark', 'loud'))]))
```

If you then run it, `ops.json` differs in one respect: it has no `resultShape` for this command. The migration does the same.

## Code that stops compiling

### `mongo-query-builder-is-mql`

- Rename `db.query.from(...)` and `db.query.rawCommand(...)` to `db.mql.from(...)` and `db.mql.rawCommand(...)`.
- Rename `query` of `mongoStatic(...)` to `mql`, also where it is destructured: `const { mql } = mongoStatic({ contract })`.
- Change the type of a variable or a parameter that holds the builder, such as `Db['query']`, to `Db['mql']`.

`db.query(plan)` and `db.execute(plan)` now run a plan, and connect the client if needed. So `(await db.runtime()).query(plan)` can become `db.query(plan)`, and the same for `execute`. The old form still works. A prepared statement still runs on `await db.runtime()`: passing `db` compiles, and throws.

`mongoQuery(...)` keeps its name.

### `mongo-orm-goes-by-model-name`

`db.orm.<name>` takes the model's name, exactly as the contract writes it. When this happens depends on what `mongo()` gets:

- **An emitted `contract.json`:** when you run `prisma contract emit`. Until then the old file loads, and `db.orm` has its old names. The rest of this page holds from the upgrade on.
- **A contract written in TypeScript:** with the upgrade, unless it sets `roots`.

Then run the type checker, and change each name in `db.orm` that it reports to the model's name. Also search for uses that it can't check: JavaScript, `db.orm[name]` with a computed name, and names in strings.

### `mongo-from-takes-a-collection-name`

Without `roots` in the source of the contract, `from(...)` and `db.raw.collection(...)` take the same names as before.

With `roots`, there are two kinds of names that no collection's name replaces, because `from(...)` finds only root models. Release 8.0.1 accepted both. An old `contract.json` that has them still loads, and `db.orm` works as before. A new `contract emit` refuses them, and the entry `mongo-embedded-model-ownership` says how to choose the collection.

- **A root whose model has no collection,** such as `roots: { comments: 'Comment' }` where `Comment` has no `collection`. `from('comments')` and `db.raw.collection('comments')` don't compile, and throw `ORM.COLLECTION_UNKNOWN`.
- **A root whose model has both an `owner` and a collection.** If the collection stores no other model, `from('comments')` compiles, and throws `ORM.OPERATION_UNSUPPORTED`. `db.raw.collection('comments')` still works.
