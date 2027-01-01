import { UnavailableStoragePort, type StoragePort } from "./storage-port";

export let storagePort: StoragePort = new UnavailableStoragePort();

export function configureStoragePort(port: StoragePort): void {
  storagePort = port;
}
