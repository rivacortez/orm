import { domainModelsAtDefaultNamespace } from '@internal/contract/types';
import { collectionRootModelsOf, type MongoContract } from '@internal/mongo-contract';
import { ormError } from './orm-errors';

type Call = 'from()' | 'from() inside lookup()';

const adviceWithoutFrom: Readonly<Record<Call, string>> = {
  'from()':
    'Write the command with db.raw, or in a migration with rawAggregate(...) or rawUpdateMany(...).',
  'from() inside lookup()': 'Write the $lookup stage yourself and add it with .pipe(stage).',
};

const collectionRootModelsByContract = new WeakMap<object, Record<string, readonly string[]>>();

/** Worked out once for each contract, because applications build plans per request. */
function cachedCollectionRootModelsOf(contract: MongoContract): Record<string, readonly string[]> {
  const known = collectionRootModelsByContract.get(contract);
  if (known !== undefined) return known;
  const rootModels = collectionRootModelsOf(domainModelsAtDefaultNamespace(contract.domain));
  collectionRootModelsByContract.set(contract, rootModels);
  return rootModels;
}

/** The name of the one root model stored in `collection`. Throws if there is none, or if there are several. */
export function rootModelNameIn(contract: MongoContract, collection: string, call: Call): string {
  const rootModels = cachedCollectionRootModelsOf(contract);
  const [name, ...others] = Object.hasOwn(rootModels, collection)
    ? (rootModels[collection] ?? [])
    : [];
  if (name === undefined) throw noRootModelError(contract, collection, call, rootModels);
  if (others.length > 0) {
    const names = [name, ...others];
    throw ormError(
      'ORM.OPERATION_UNSUPPORTED',
      `${call}: the collection "${collection}" stores several models: ${names.join(', ')}. Nothing in a document says to which of them it belongs, so from() can't tell which fields it has. ${adviceWithoutFrom[call]} You can also use the ORM (db.orm), but it doesn't tell the models apart either: each of them reads, updates and deletes the documents of all.`,
      { meta: { collection, models: names } },
    );
  }
  return name;
}

function noRootModelError(
  contract: MongoContract,
  collection: string,
  call: Call,
  rootModels: Record<string, readonly string[]>,
) {
  const models = Object.entries(domainModelsAtDefaultNamespace(contract.domain));
  const taken = Object.keys(rootModels).filter((name) => rootModels[name]?.length === 1);
  const usable = `Collections that from() takes: ${taken.join(', ')}`;
  const stored = models
    .filter(([, model]) => model.storage['collection'] === collection)
    .map(([name]) => name);
  if (stored.length > 0) {
    return ormError(
      'ORM.OPERATION_UNSUPPORTED',
      `${call}: can't be used on the collection "${collection}", because it stores only embedded models or variants: ${stored.join(', ')}. ${adviceWithoutFrom[call]} ${usable}`,
      { meta: { collection, models: stored } },
    );
  }
  const home = models.find(([name]) => name === collection)?.[1].storage['collection'];
  const hint =
    home === undefined ? '' : ` The model "${collection}" is stored in the collection "${home}".`;
  return ormError(
    'ORM.COLLECTION_UNKNOWN',
    `${call}: the contract has no collection "${collection}". Pass a collection's name in the database, not a model's.${hint} ${usable}`,
    { meta: { collection } },
  );
}
