// Browser stand-in for Node's `assert`, used by sunwell's dependencies.
const assert = (value: unknown, message?: string): void => {
  if (!value) throw new Error(message ?? "assertion failed");
};
assert.equal = (a: unknown, b: unknown, message?: string): void => assert(a == b, message);
assert.ok = assert;
export default assert;
