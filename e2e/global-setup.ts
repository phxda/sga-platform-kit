import { cleanupE2eData } from "./helpers/cleanup";

// Clean before (a previous run may have been interrupted) and after every run.
export default function globalSetup() {
  cleanupE2eData();
  return () => cleanupE2eData();
}
