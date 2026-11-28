// Unit tests that need fetch provide a response fixture. Unmocked requests
// must not probe the operator's live Gateway when a worker tears down.
globalThis.fetch = () => Promise.reject(new Error('Unmocked fetch in Workspace unit test'))
