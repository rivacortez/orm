import type { MongoContract, MongoModelsMap } from './contract-types';

type ModelCollection<TModel> = TModel extends {
  readonly storage: { readonly collection: infer Collection extends string };
}
  ? Collection
  : never;

/**
 * The name of a collection the contract's models are stored in. Any string for a contract typed as plain `MongoContract`.
 *
 * The last `extends` changes nothing in the type, but makes a compile error list the names of the collections. Without it, the error says only `CollectionName<...>`.
 */
export type CollectionName<TContract extends MongoContract> =
  string extends keyof MongoModelsMap<TContract>
    ? string
    : [
          {
            [Model in keyof MongoModelsMap<TContract>]: ModelCollection<
              MongoModelsMap<TContract>[Model]
            >;
          }[keyof MongoModelsMap<TContract>],
        ] extends [infer Name extends string]
      ? Name
      : never;
