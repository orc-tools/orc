// orc-ui: what the computer that runs Orc calls things, so a message on Windows
// never names the Mac's Finder or Keychain. It has no imports, so the QA
// window can use it too.

const onWindows = () => Boolean(window.ORC_INSTANCE?.windows);

export const fileManagerName = () => (onWindows() ? 'Explorer' : 'Finder');

export const showInFileManagerLabel = () => `Show in ${fileManagerName()}`;

// Orc on Linux names its own store. A page from an older Orc names none.
export const secretStoreName = () => window.ORC_INSTANCE?.secretStore
  || (onWindows() ? 'Windows credential store' : 'Keychain');
