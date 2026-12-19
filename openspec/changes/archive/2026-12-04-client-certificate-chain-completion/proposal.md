# Proposal: Client certificate chain completion

## Intent

With a client certificate, Patchright verifies servers from Node (`tls.connect`), and Node does not follow AIA. A site that omits its intermediate (`*.administracionelectronica.gob.es`, issuer `RapidSSL TLS RSA CA G1`) fails with `unable to verify the first certificate` on every OS. The spike proved that fetching the intermediate and calling `tls.setDefaultCACertificates` before launch fixes it.

## Scope

### In Scope
- Before every certificate launch (TUI and CLI replay, recording), probe the assigned origins in parallel, unverified and without the client certificate. Failures are never fatal.
- Incomplete chain: follow AIA "CA Issuers" URLs (HTTP/HTTPS, DER/PEM) within a fixed depth, timeouts and a size cap. Keep only CA certificates that issue the previous one (`checkIssued` plus signature) in a chain ending at a default or system CA.
- While a certificate is in use, Node's default CA list is default + system + those intermediates. Replay: the parent adds the PEMs to the hand-off line (no pfx needed); the prelude applies the list before launching. Recording: composition applies it in-process.
- Node minimum 22.19.0: `engines`, `MINIMUM_NODE`, minimum-version CI jobs, docs.

### Out of Scope
- PKCS#7 AIA responses, OCSP/CRL, disabling server verification, vault format changes, a version bump beyond 0.3.0.

## Capabilities

### New Capabilities
- `server-trust`: origin probe, AIA completion rules, limits, failure handling, the CA list.

### Modified Capabilities
- `replay`: the hand-off carries the intermediates, computed before spawn.
- `script-generation`: the prelude sets the CA list before launch.
- `recording-capture`: the CA list applies to a certificate recording.
- `environment-setup`: Node >= 22.19.
- `repository-quality`: the clean-install job uses Node 22.19.0.

## Approach

- New feature `src/server-trust/`: pure `domain/` (CA Issuers parsing, walk decisions, limits, list union); `application/` use case over ports (chain probe, issuer fetcher, certificate inspector, trust store); `adapters/` over `node:tls`, `node:http(s)` and `X509Certificate`.
- Composition calls it from `client-certificate-launch.ts` (both replay paths) and `recording-launch.ts`. `ClientCertificateHandoff` and `serializeHandoffLine` gain the PEM list; the unreleased hand-off stays version 1.
- Without a certificate: no probe, byte-identical scripts, unchanged spawn and launch.

## Affected Areas

| Area | Impact |
|------|--------|
| `src/server-trust/` | New |
| `src/shared/domain/client-certificate.ts`, `src/replay/domain/certificate-handoff.ts`, `src/script-generation/domain/certificate-prelude.ts` | Modified |
| `src/composition/` (`client-certificate-launch`, `recording-launch`, wiring) | Modified |
| `minimum-node-version.ts`, `package.json`, `ci.yml`, `publish-npm.workflow.yml`, README, CONTRIBUTING, SECURITY, AGENTS | Modified |

## Risks

| Risk | Likelihood | Mitigation |
|------|------------|------------|
| A TLS 1.2 server requiring a certificate aborts before its chain is readable | Med | Design spike; non-fatal |
| The process-wide list outlives a TUI recording | Med | Restore it afterwards (assumption 1) |
| System store widens Node's trust | Low | Matches the OS browser; SECURITY.md |
| An AIA URL targets an internal host | Low | Same fetch a browser makes; bounded |

## Rollback Plan

Revert this change's commits before PR #22 merges.

## Dependencies

- Node >= 22.19.0. Applies after `client-certificate-request-notice` (shared composition files).

## Success Criteria

- [ ] Against an mTLS fixture omitting its intermediate (AIA served locally), replay and recording succeed.
- [ ] Untrusted or non-issuing AIA certificates are never added.
- [ ] Without a certificate, scripts are byte-identical and spawn and launch are unchanged.

## Proposal question round

Assumptions for the owner to confirm (auto mode, not asked directly):
1. The TUI restores the previous CA list when a certificate recording ends.
2. Fetched certificates must also be currently valid.
3. The design fixes depth (about 3), timeouts, size cap and an overall deadline; nothing is cached.
4. Completion failures print nothing, so CLI stderr stays empty.
