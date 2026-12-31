import { domainModelsAtDefaultNamespace } from '@internal/contract/types';
import { collectionRootModelsOf, type MongoContract } from '@internal/mongo-contract';
import { ormError } from './orm-errors';

const adviceForASharedCollection = {
  'from()':
    'Use the ORM (db.orm), where a query on any of these models also reads, updates and deletes the documents of the others. Or write the command with db.raw, or with rawCommand(...) where there is only mongoQuery(...), as in a migration.',
  'from() inside lookup()':
    'Write the $lookup stage yourself and add it with .pipe(stage). Or use the ORM (db.orm), where a query on any of these models also reads the documents of the others.',
} as const;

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
export function rootModelNameIn(
  contract: MongoContract,
  collection: string,
  call: keyof typeof adviceForASharedCollection,
): string {
  const rootModels = cachedCollectionRootModelsOf(contract);
  const [name, ...others] = Object.hasOwn(rootModels, collection)
    ? (rootModels[collection] ?? [])
    : [];
  if (name === undefined) throw noRootModelError(contract, collection, call, rootModels);
  if (others.length > 0) {
    const names = [name, ...others];
    throw ormError(
      'ORM.OPERATION_UNSUPPORTED',
      `${call}: the collection "${collection}" stores several models: ${names.join(', ')}. Nothing in its documents tells the models apart, so it is not known which fields they have. ${adviceForASharedCollection[call]}`,
      { meta: { collection, models: names } },
    );
  }
  return name;
}

function noRootModelError(
  contract: MongoContract,
  collection: string,
  call: string,
  rootModels: Record<string, readonly string[]>,
) {
  const models = Object.entries(domainModelsAtDefaultNamespace(contract.domain));
  const usable = `Collections: ${Object.keys(rootModels).join(', ')}`;
  const meta = { collection };
  const stored = models
    .filter(([, model]) => model.storage['collection'] === collection)
    .map(([name]) => name);
  if (stored.length > 0) {
    return ormError(
      'ORM.COLLECTION_UNKNOWN',
      `${call}: the collection "${collection}" stores only models that are embedded in another model or are variants of one: ${stored.join(', ')}. Use db.raw or rawCommand(...) for it. ${usable}`,
      { meta },
    );
  }
  const home = Object.entries(rootModels).find(([, names]) => names.includes(collection))?.[0];
  const hint =
    home === undefined ? '' : ` The model "${collection}" is stored in the collection "${home}".`;
  return ormError(
    'ORM.COLLECTION_UNKNOWN',
    `${call}: the contract has no collection "${collection}". Pass a collection's name in the database, not a model's.${hint} ${usable}`,
    { meta },
  );
}
