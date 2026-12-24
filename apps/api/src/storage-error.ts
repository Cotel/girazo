import { Schema } from "effect";

/** The store could not write or read, whichever store it is. */
// oxlint-disable-next-line unicorn/throw-new-error -- it declares the class, it does not throw it
export class StorageError extends Schema.TaggedError<
  StorageError,
  { readonly brand: unique symbol }
>()("StorageError", {
  cause: Schema.Defect(),
  operation: Schema.Literals(["Record", "Read"]),
}) {}
