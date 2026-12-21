import { DurableObject, WorkerEntrypoint } from "aether-identity:workers";
import * as exports from "./index.js";

class Entrypoint extends WorkerEntrypoint {}

$HANDLERS

export default Entrypoint;
