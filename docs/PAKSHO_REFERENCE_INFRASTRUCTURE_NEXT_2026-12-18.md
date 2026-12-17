# Reference infrastructure — checkpoint 2026-12-18

Product remains 0aa04be1d1e0ce0e800e929475d8995fa72f4d31; governance base ed39cece4c9b1599a3f530dc076291e8af8be0fa. No APK, OTA, production or original local checkout change.

## Observed
- GitHub integration branch rule 88039061: initially only release-identity was required; strict PR/current-base and one approval enabled, administrators could bypass. Changes for all six checks and no administrator bypass submitted, but GitHub requires owner reauthentication. Do not claim saved or test a direct push until reread.
- LENOVO-YOGA370 listener C:\central-runner\bin\Runner.Listener.exe PID 4240; other runner PID 5128 left untouched. No service verified. Owner must authorize official service reconfiguration and coordinated restart.
- Existing journal evidence accepted; restart not performed.
- Owner key is not enrolled; signed builds intentionally fail closed. Private key must stay offline with owner.
- New proof-of-concept: scripts/reference-db-proof.cjs wraps actual node:sqlite DatabaseSync in a supervised IPC child and checks exact realpath, initial digest and absence of SQLite sidecars; reads PRAGMA database_list. Child fixture test passed (1/1, four actual process cases: correct copy, wrong path, wrong digest, unexpected WAL). Not an actual Paksho server run.

## Next integration
Use existing build and embedded-reference controls rather than duplicate them. Parent must validate signed approved reference, independent clean checkout and approved resource hashes, create an exclusive per-session database copy, keep original immutable, spawn approved server entrypoint with fixed env and preload, verify fresh IPC challenge + actual child PID + digest, then compare same PID/process-instance to live port 4005 and authenticated receipts from both apps. Keep child supervised throughout start/finish and terminate only its own process. Test actual server with an isolated copy before declaring success. This experimental helper alone is not a security boundary against arbitrary code, concurrent filesystem writers, or a compromised host; restrict the session directory ACL and avoid concurrent writers. No old APK satisfies embedded-product identity yet.

## Reusable architecture
Reuse central Runner registration and existing journal scripts, GitHub required checks, signed permits, artifact digest and provenance checks. Separate project repository allowlists, checkout/work/archive roots, service account permissions, ports, API and data settings, signing public keys, artifact approvals and retention policy. Local archives may contain private recovery data; sync only allowlisted sanitized metadata and acknowledgements. Never share raw patch/database/credentials between projects or upload them. Use project-specific CI adapters with common validation contracts, not parallel monitoring agents. Store project unchanged. No readiness for build or release until owner key, protected checks, genuine database proof, and restart/service tests complete.

Activity checkpoint: fixture test completed; no product modification; next action owner confirms GitHub sudo and supplies public key only, then negative protection and real supervised server proof; PR #51 and laptop-control PR #1 remain open.
