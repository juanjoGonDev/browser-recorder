# Delta for script-library

## ADDED Requirements

### Requirement: Certificate origin derivation sees every navigated origin

The origins derived from a saved recording MUST include the https origin of every URL a recorded page navigated through, including intermediate hops of a page-initiated navigation chain, each kept as its own `wait-for-url` step because merging happens only within one origin, in first-seen order, de-duplicated, ignoring non-https and invalid URLs. The existing merge rule (user origins first, de-duplicated, capped at 32) is unchanged. How the recording preserves intermediate hops is a design decision; the observable outcome is the derived list.

#### Scenario: Intermediate hops of a login chain
- GIVEN a recording whose page chain was `https://sede.test/icp/acEntrada`, `https://pasarela.clave.test/Proxy2/ServiceProvider`, `https://pasarela-ident.clave.test/IdP2/AuthenticateCitizen`, `https://sede.test/icp/acEntrada`, captured as one `wait-for-url` step per consecutive same-origin run
- WHEN origins are derived from the saved recording
- THEN the result is `https://sede.test`, `https://pasarela.clave.test`, `https://pasarela-ident.clave.test`, in that order

#### Scenario: Cross-origin hop stays its own step
- GIVEN an intermediate hop on a host that the final step's URL does not mention, committed as its own `wait-for-url` step, and an `http:` hop in the same chain
- WHEN origins are derived
- THEN that host's origin is still present and the non-https hop is ignored; a server 302 hop that never committed has no step and no origin

#### Scenario: Recordings without hop data
- GIVEN a recording saved before this change, with only `goto` and `wait-for-url` URLs
- WHEN origins are derived
- THEN the result is the same as before this change
