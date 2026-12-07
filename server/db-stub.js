export function resetDatabase() {
  const err = new Error('Resetting data is switched off on the live system.');
  err.userFacing = true;
  throw err;
}
