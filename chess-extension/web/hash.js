import {sha256} from '@noble/hashes/sha256';
globalThis.webHash=seed=>sha256(new TextEncoder().encode(seed)).buffer;
