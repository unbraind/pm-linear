# Changelog

## Unreleased

### Fixed

- Export and sync all items in a project with item types of other packages ([pm-linear-package-types](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-package-types.toon))

## 2027.1.2 - 2027-01-02

### Fixed

- Require pm 2026.11.23, because with older versions a command started through the SDK can wait forever ([pm-linear-minimum-pm](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-minimum-pm.toon))

## 2027.1.1 - 2027-01-01

### Dependencies

- Bump jscpd ([#333](https://github.com/unbraind/pm-linear/pull/333))

## 2026.12.31 - 2026-12-31

### Removed

- Test or remove the code that no test process ran ([pm-linear-raw-coverage-gaps](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-raw-coverage-gaps.toon))

### Other

- Run the Bun gate of CI Deep at quick depth ([pm-linear-quick-bun-gate](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-quick-bun-gate.toon))

### Dependencies

- Bump minimatch from 11.0.12 to 11.0.31 ([#329](https://github.com/unbraind/pm-linear/pull/329))

## 2026.12.30 - 2026-12-30

### Fixed

- Counter-proofs that are not part of CI are out of date ([pm-linear-stale-counter-proofs](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-stale-counter-proofs.toon))
- Work with pm 2026.12.29 ([pm-linear-pm-2026-12-29](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-pm-2026-12-29.toon))

## 2026.12.29 - 2026-12-29

### Added

- Import parents, blockers and related issues from Linear ([pm-linear-import-relations](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-import-relations.toon))

### Fixed

- pm linear sync refuses the documented --project-map without a value ([pm-linear-bare-project-map](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-bare-project-map.toon))

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#323](https://github.com/unbraind/pm-linear/pull/323))

## 2026.12.28 - 2026-12-28

### Added

- A push sends only what changed in pm ([pm-linear-push-changed-fields](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-push-changed-fields.toon))

### Fixed

- An import asks for no more than Linear accepts ([pm-linear-query-limit](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-query-limit.toon))
- A push links new issues and leaves the identifier out of titles ([pm-linear-export-round-trip](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-export-round-trip.toon))
- Issues that Linear canceled are canceled in pm ([pm-linear-canceled-stays-canceled](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-canceled-stays-canceled.toon))
- A sync leaves ignored Linear fields of existing items alone ([pm-linear-ignore-keeps-values](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ignore-keeps-values.toon))

### Other

- Describe the declarations that the docstring check did not see ([pm-linear-docstrings-after-interfaces](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-docstrings-after-interfaces.toon))

## 2026.12.27 - 2026-12-27

No changes.

## 2026.12.26 - 2026-12-26

### Fixed

- An export can create the same Linear issue twice after a timeout or server error ([pm-linear-23ct](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-23ct.toon))

### Other

- Close delivered pm items and reserve in progress for active work (2026-10-24) ([pm-linear-r2ay](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-r2ay.toon)) (recorded late, declared release v2026.11.23)

## 2026.12.25 - 2026-12-25

### Fixed

- Legacy Linear upsert to a closed status omits the required close reason ([pm-linear-uhu6](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-uhu6.toon)) (recorded late, declared release v2026.11.01)

### Other

- Adopt pm-cli 2026.11.23 host-aligned SDK behaviour ([pm-linear-sdk-host-alignment-1122](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-sdk-host-alignment-1122.toon)) (recorded late, declared release v2026.11.23)
- Adopt the released reusable Daily Release caller ([pm-linear-release-caller-rollout](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-release-caller-rollout.toon)) (recorded late, declared release v2026.11.16)
- Keep dependency bullets when a closed item covers a release window ([pm-linear-lg6p](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-lg6p.toon)) (recorded late, declared release v2026.11.23)
- Use the unbrained commit identity ([pm-linear-identity-unbrained](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-identity-unbrained.toon)) (recorded late, declared release v2026.11.20)

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#306](https://github.com/unbraind/pm-linear/pull/306))

## 2026.12.24 - 2026-12-24

### Fixed

- Authenticate CI release lookups and continue merged releases from their tag ([pm-linear-ci-token-continuation](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ci-token-continuation.toon))

### Dependencies

- Bump pm-changelog from 2026.12.19 to 2026.12.20 in the pm-toolchain group ([#304](https://github.com/unbraind/pm-linear/pull/304))

## 2026.12.23 - 2026-12-23

### Dependencies

- Bump the dependencies group across 1 directory with 2 updates ([#298](https://github.com/unbraind/pm-linear/pull/298))

## 2026.12.22 - 2026-12-22

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#300](https://github.com/unbraind/pm-linear/pull/300))

## 2026.12.21 - 2026-12-21

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#297](https://github.com/unbraind/pm-linear/pull/297))

## 2026.12.20 - 2026-12-20

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#295](https://github.com/unbraind/pm-linear/pull/295))
- Bump the pm-github-workflows group with 2 updates ([#294](https://github.com/unbraind/pm-linear/pull/294))
- Bump the codeql-action group with 2 updates ([#293](https://github.com/unbraind/pm-linear/pull/293))

## 2026.12.19 - 2026-12-19

### Dependencies

- Bump @babel/eslint-parser ([#291](https://github.com/unbraind/pm-linear/pull/291))

## 2026.12.18 - 2026-12-18

### Closed

- Closed: Preserve published changelog sections through the 2026.12.12 toolchain bump ([pm-linear-github-18076be0368a-279](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-279.toon))

## 2026.12.17 - 2026-12-17

### Fixed

- Resolve the public SDK export in packed estimate acceptance ([pm-linear-b0uz](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-b0uz.toon))
- Flaky CI Deep: network.test.ts cleanup fails with ENOTEMPTY while pm CLI telemetry still writes into the test HOME ([pm-linear-github-18076be0368a-283](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-283.toon))

## 2026.12.16 - 2026-12-16

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#277](https://github.com/unbraind/pm-linear/pull/277))

## 2026.12.15 - 2026-12-15

### Dependencies

- Bump eslint ([#278](https://github.com/unbraind/pm-linear/pull/278))

## 2026.12.14 - 2026-12-14

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#274](https://github.com/unbraind/pm-linear/pull/274))
- Bump the dependencies group with 2 updates ([#275](https://github.com/unbraind/pm-linear/pull/275))

## 2026.12.13 - 2026-12-13

### Other

- Keep changelog:check in the form release preparation writes ([pm-linear-z932](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-z932.toon))

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml ([#270](https://github.com/unbraind/pm-linear/pull/270))
- Bump the pm-github-workflows group with 2 updates ([#269](https://github.com/unbraind/pm-linear/pull/269))
- Bump the codeql-action group with 2 updates ([#268](https://github.com/unbraind/pm-linear/pull/268))

## 2026.12.12 - 2026-12-12

### Dependencies

- Bump @unbrained/pm-cli ([#266](https://github.com/unbraind/pm-linear/pull/266))

## 2026.12.11 - 2026-12-11

### Other

- Use pm-ops' shared changelog date verifier export ([pm-linear-shared-changelog-date](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-shared-changelog-date.toon))
- Adopt the canonical fleet ESLint and duplication gates ([pm-linear-quality-gates-258](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-quality-gates-258.toon))

### Dependencies

- Bump the pm-toolchain group across 1 directory with 2 updates ([#263](https://github.com/unbraind/pm-linear/pull/263))

## 2026.12.9 - 2026-12-09

No changes.

## 2026.12.8 - 2026-12-08

### Dependencies

- Bump unbraind/pm-ops/.github/workflows/daily-release.yml from 2026.11.18 to 2026.12.04 ([#242](https://github.com/unbraind/pm-linear/pull/242))

## 2026.12.6 - 2026-12-06

### Dependencies

- Bump the pm-github-workflows group with 2 updates ([#254](https://github.com/unbraind/pm-linear/pull/254))

## 2026.11.27 - 2026-12-02

### Dependencies

- Bump @types/node from 26.6.6 to 26.6.11 in the dependencies group ([#250](https://github.com/unbraind/pm-linear/pull/250))
- Bump the codeql-action group with 2 updates ([#248](https://github.com/unbraind/pm-linear/pull/248))
- Bump @unbrained/pm-cli from 2026.11.23 to 2026.11.24 in the pm-toolchain group ([#246](https://github.com/unbraind/pm-linear/pull/246))

## 2026.11.23 - 2026-11-26

### Closed

- Closed: fix(release): clear stale approval state before merge-wait timeout diagnosis ([pm-linear-github-18076be0368a-200](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-200.toon))

### Dependencies

- Bump the codeql-action group with 2 updates ([#241](https://github.com/unbraind/pm-linear/pull/241))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml from 2026.11.15 to 2026.11.18 ([#233](https://github.com/unbraind/pm-linear/pull/233))
- Bump unbraind/pm-ops/.github/workflows/daily-release.yml from 2026.11.14 to 2026.11.18 ([#234](https://github.com/unbraind/pm-linear/pull/234))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml from 2026.11.15 to 2026.11.18 ([#235](https://github.com/unbraind/pm-linear/pull/235))

## 2026.11.20 - 2026-11-20

No changes.

## 2026.11.16 - 2026-11-16

No changes.

## 2026.11.13 - 2026-11-13

### Dependencies

- Bump @unbrained/pm-cli ([#220](https://github.com/unbraind/pm-linear/pull/220))
- Bump @unbrained/pm-cli from 2026.11.7 to 2026.11.8 in the pm-toolchain group ([#218](https://github.com/unbraind/pm-linear/pull/218))

## 2026.11.11 - 2026-11-11

### Other

- Migrate PR206 to the November 4 pm toolchain ([pm-linear-toolchain-1104](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-toolchain-1104.toon))

### Closed

- Closed: PR187 SDK toolchain update fails missing-configuration closure and ownership reads ([pm-linear-github-18076be0368a-188](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-188.toon))
- Closed: SDK 2026.11.1 upgrade refuses parent:none in Linear creation paths ([pm-linear-github-18076be0368a-207](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-207.toon))

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#216](https://github.com/unbraind/pm-linear/pull/216))
- Bump the pm-toolchain group with 3 updates ([#214](https://github.com/unbraind/pm-linear/pull/214))
- Bump the codeql-action group across 1 directory with 2 updates ([#210](https://github.com/unbraind/pm-linear/pull/210))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#211](https://github.com/unbraind/pm-linear/pull/211))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#212](https://github.com/unbraind/pm-linear/pull/212))

## 2026.11.4 - 2026-11-04

### Fixed

- PR187 toolchain bump still fails the two missing-configuration read fixtures ([pm-linear-hb2g](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-hb2g.toon))
- Gated sync still refuses GitHub \#134 import ownership across two closed PM records ([pm-linear-29uv](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-29uv.toon))

### Closed

- Closed: Disambiguate GitHub \#134 import ownership while preserving both PM records ([pm-linear-github-18076be0368a-198](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-198.toon))
- Closed: PR183 current release gates fail 100% function coverage after 400 passing tests ([pm-linear-github-18076be0368a-184](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-184.toon))

### Dependencies

- Bump @types/node ([#202](https://github.com/unbraind/pm-linear/pull/202))
- Bump the pm-toolchain group across 1 directory with 3 updates ([#187](https://github.com/unbraind/pm-linear/pull/187))

## 2026.11.1 - 2026-11-01

### Added

- Preserve team estimate scales and explicit effort conversions ([pm-linear-estimate-unit-provenance](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-estimate-unit-provenance.toon))

### Fixed

- Restore generated notes for prepared 2026.10.29 ([pm-linear-release-notes-1029](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-release-notes-1029.toon))

### Closed

- Closed: Reconcile complete-corpus dry-run support with the inherited isolation-copy admission budget ([pm-linear-github-18076be0368a-193](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-193.toon))
- Closed: Preserve the explicit atomic-request boundary when migrating to forward-only imports ([pm-linear-github-18076be0368a-191](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-191.toon))

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#196](https://github.com/unbraind/pm-linear/pull/196))
- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#197](https://github.com/unbraind/pm-linear/pull/197))

## 2026.10.29 - 2026-10-29

### Added

- Preview Linear field ownership and same-field conflicts ([pm-linear-field-ownership](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-field-ownership.toon))

## 2026.10.28 - 2026-10-28

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#185](https://github.com/unbraind/pm-linear/pull/185))
- Bump the pm-toolchain group with 3 updates ([#181](https://github.com/unbraind/pm-linear/pull/181))

## 2026.10.27 - 2026-10-27

### Other

- Verify the 2026-10-25 SDK adoption audit disposition ([pm-linear-292r](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-292r.toon))

## 2026.10.26 - 2026-10-26

### Added

- Read the bounded missing Linear prerequisite frontier ([pm-linear-focused-closure](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-focused-closure.toon))

### Other

- Point the npm homepage at the package catalog and link the author ([pm-linear-1y6b](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-1y6b.toon))

### Closed

- Closed: Point the npm homepage at the package's website and link the author ([pm-linear-github-18076be0368a-176](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-176.toon))

## 2026.10.25 - 2026-10-25

### Added

- Capture selected Linear threads as revisioned evidence notes ([pm-linear-thread-capture](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-thread-capture.toon))
- Refuse Linear sync when negotiated workflow schema drifts ([pm-linear-schema-drift](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-schema-drift.toon))

### Changed

- Map Linear canonical canceled and duplicate state types to closed ([pm-linear-canonical-terminal-states](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-canonical-terminal-states.toon))

### Dependencies

- Bump unbraind/pm-github/.github/workflows/pm-github-sync.yml ([#171](https://github.com/unbraind/pm-linear/pull/171))
- Bump unbraind/pm-github/.github/workflows/pm-github-closeout.yml ([#170](https://github.com/unbraind/pm-linear/pull/170))
- Bump the codeql-action group with 2 updates ([#169](https://github.com/unbraind/pm-linear/pull/169))

## 2026.10.24 - 2026-10-24

### Dependencies

- Bump the pm-toolchain group across 1 directory with 3 updates ([#161](https://github.com/unbraind/pm-linear/pull/161))

## 2026.10.23 - 2026-10-23

### Changed

- Enable the gated GitHub issue sync ([pm-linear-rgol](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-rgol.toon))
- Adopt pm-github 2026.10.16: default-branch-safe gated sync and daily gated closeout PRs ([pm-linear-1taz](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-1taz.toon))

### Fixed

- Release recovery refuses a release commit merged with the GitHub squash suffix ([pm-linear-1cpw](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-1cpw.toon))
- A release that merges but fails to publish is abandoned by the next day's run ([pm-linear-yyr9](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-yyr9.toon))
- The changelog gate stamps an untagged version with the current date, so its verdict flips every midnight with no commit ([pm-linear-vc2f](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-vc2f.toon))
- The release job authenticated with a stored npm token that expired, so publishing stopped while every other gate stayed green ([pm-linear-9hw2](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-9hw2.toon))
- A release run bumped and committed a new version every night while publishing was impossible, because the only externally-failable step runs last ([pm-linear-kq42](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-kq42.toon))

### Closed

- Closed: Harden the release merge wait against mergeStateStatus deadlock ([pm-linear-niyz](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-niyz.toon))
- Closed: The publish-attestation gate misses a publish routed through an unquoted shell variable ([pm-linear-pa9x](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-pa9x.toon))

## 2026.10.21 - 2026-10-21

No changes.

## 2026.10.20 - 2026-10-20

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#157](https://github.com/unbraind/pm-linear/pull/157))

## 2026.10.18 - 2026-10-18

### Dependencies

- Bump the codeql-action group with 2 updates ([#155](https://github.com/unbraind/pm-linear/pull/155))

## 2026.10.17 - 2026-10-17

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#153](https://github.com/unbraind/pm-linear/pull/153))

## 2026.10.16 - 2026-10-16

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#149](https://github.com/unbraind/pm-linear/pull/149))

## 2026.10.15 - 2026-10-15

### Dependencies

- Bump @unbrained/pm-cli ([#147](https://github.com/unbraind/pm-linear/pull/147))

## 2026.10.14 - 2026-10-14

### Dependencies

- Bump @types/node ([#144](https://github.com/unbraind/pm-linear/pull/144))
- Bump @unbrained/pm-cli ([#143](https://github.com/unbraind/pm-linear/pull/143))

## 2026.10.10 - 2026-10-10

### Dependencies

- Bump the pm-toolchain group with 3 updates ([#141](https://github.com/unbraind/pm-linear/pull/141))

## 2026.10.9 - 2026-10-09

### Dependencies

- Bump the pm-toolchain group with 2 updates ([#139](https://github.com/unbraind/pm-linear/pull/139))

## 2026.10.8 - 2026-10-08

### Fixed

- Certify complete local item reads before Linear reconciliation and export ([pm-linear-ldqw](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ldqw.toon))

### Closed

- Closed: Certify complete local item reads before Linear sync and export ([pm-linear-github-18076be0368a-134](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-github-18076be0368a-134.toon))

## 2026.10.5 - 2026-10-05

### Other

- Auto-merge green Dependabot updates and group the pm toolchain into one daily PR ([pm-linear-1hnc](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-1hnc.toon))

## 2026.10.3 - 2026-10-03

No changes.

## 2026.9.26 - 2026-09-26

### Other

- Certify pm CLI 2026.9.23 and adopt the guarded pm-ops merge-driver launcher ([pm-linear-kdum](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-kdum.toon))

## 2026.9.22 - 2026-09-22

### Fixed

- A publish that npm accepts late is reported as failed and the GitHub Release is skipped on bun mirror lag ([pm-linear-seq7](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-seq7.toon))

### Other

- Certify pm CLI 2026.9.21 and install merge drivers through the canonical pm-ops launcher ([pm-linear-em7w](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-em7w.toon))

### Dependencies

- Bump @types/node from 26.5.1 to 26.6.2 ([#120](https://github.com/unbraind/pm-linear/pull/120))

## 2026.9.19 - 2026-09-19

No changes.

## 2026.9.18 - 2026-09-18

### Other

- Certify pm CLI 2026.9.17 ([pm-linear-beeo](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-beeo.toon))

## 2026.9.13 - 2026-09-13

### Other

- Certify pm CLI 2026.9.12 and the pm-ops 2026.9.11 auditor ([pm-linear-hq5i](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-hq5i.toon))

### Dependencies

- Bump @types/node from 26.4.1 to 26.5.1 ([#110](https://github.com/unbraind/pm-linear/pull/110))
- Bump pm-changelog from 2026.9.6 to 2026.9.9 ([#111](https://github.com/unbraind/pm-linear/pull/111))
- Bump the codeql-action group with 2 updates ([#112](https://github.com/unbraind/pm-linear/pull/112))

## 2026.9.11 - 2026-09-11

### Other

- Certify pm CLI 2026.9.10 and pick up the canonical auditor fixes the lockfile was holding back ([pm-linear-tyq9](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-tyq9.toon))

## 2026.9.9 - 2026-09-09

No changes.

## 2026.9.8 - 2026-09-08

### Security

- Consume the canonical attestation gate instead of carrying a copy of it ([pm-linear-onxx](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-onxx.toon))

### Other

- Harden the attestation consumer suite to match the rest of the converged fleet ([pm-linear-ku56](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-ku56.toon))

## 2026.9.6 - 2026-09-06

### Fixed

- Bound the release-date control by version so it cannot certify a heading it does not recognise ([pm-linear-ndrd](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ndrd.toon))
- Adopt pm CLI 2026.9.5 and repair the release-date control that its changelog fix invalidated ([pm-linear-tfj7](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-tfj7.toon))

### Dependencies

- Bump @types/node from 26.4.0 to 26.4.1 ([#98](https://github.com/unbraind/pm-linear/pull/98))

## 2026.9.1 - 2026-09-01

### Fixed

- A test stub trims dashes with an alternation that is retried from every position ([pm-linear-4yle](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-4yle.toon))
- The validate diagnostic logged four characters of the API key and its exact length, and neither belongs in a log line ([pm-linear-unfa](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-unfa.toon))
- This repository has never produced a static analysis, because it runs no CodeQL workflow ([pm-linear-exy3](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-exy3.toon))
- Group codeql-action bumps into one pull request to end the split-PR deadlock ([pm-linear-k37l](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-k37l.toon))

## 2026.8.31 - 2026-08-31

### Closed

- Closed: Pin pm-changelog 2026.8.30 before the next release ([pm-linear-ljx3](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ljx3.toon))
- Closed: The release changelog remained Unreleased after the release tag was created ([pm-linear-fkps](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-fkps.toon))

### Dependencies

- Bump @unbrained/pm-cli from 2026.8.22 to 2026.8.27 ([#88](https://github.com/unbraind/pm-linear/pull/88))
- Bump @types/node from 26.2.0 to 26.4.0 ([#89](https://github.com/unbraind/pm-linear/pull/89))

## 2026.8.29 - 2026-08-29

### Fixed

- Close PR 85 review findings after main rebase ([pm-linear-jyi2](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-jyi2.toon))
- A failed provenance publish silently falls back to an unattested one ([pm-linear-tw31](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-tw31.toon))

## 2026.8.28 - 2026-08-28

### Fixed

- changelog scripts read the pm workspace with default budgets instead of canonical complete reads ([pm-linear-4so4](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-4so4.toon))

### Other

- Drop inert pm manifest key and guard the closed manifest vocabulary ([pm-linear-ck8r](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-ck8r.toon))

### Closed

- Closed: The identity gate deadlocks the one remediation its own failure message prescribes ([pm-linear-ofoe](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ofoe.toon))

### Dependencies

- Bump pm-changelog from 2026.8.12 to 2026.8.17 ([#75](https://github.com/unbraind/pm-linear/pull/75))
- Bump pm-ops from 2026.8.10 to 2026.8.17 ([#74](https://github.com/unbraind/pm-linear/pull/74))

## 2026.8.16 - 2026-08-16

### Fixed

- A globally-scoped preflight override collides with every other installed package, so pm health can never be green ([pm-linear-hwol](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-hwol.toon))

### Deprecated

- The deprecated linear-sync importer alias loses its credential gate when the preflight override is scoped ([pm-linear-ydo4](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ydo4.toon))

### Dependencies

- Bump pm-changelog from 2026.8.6 to 2026.8.12 ([#71](https://github.com/unbraind/pm-linear/pull/71))
- Bump @types/node from 26.1.2 to 26.2.0 ([#70](https://github.com/unbraind/pm-linear/pull/70))
- Bump pm-ops from 2026.8.8 to 2026.8.10 ([#68](https://github.com/unbraind/pm-linear/pull/68))

## 2026.8.10 - 2026-08-10

### Fixed

- The shared script launcher skipped every gate it guarded when a path could not be resolved ([pm-linear-lonp](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-lonp.toon))
- The release merge-wait queried branch protection, which the workflow token can never read ([pm-linear-0u8d](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-0u8d.toon))

### Closed

- Closed: Converge changelog generation and verification on replace mode ([pm-linear-semp](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-semp.toon))

## 2026.8.9 - 2026-08-09

### Fixed

- Release workflow publishes to npm before advancing protected main, desyncing npm from git ([pm-linear-j7oc](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-j7oc.toon))

### Other

- Reconcile git main to the 2026.8.9 release npm already serves ([pm-linear-33nf](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-33nf.toon))

### Closed

- Closed: Adopt the canonical pm-ops docstring gate and document all source declarations ([pm-linear-085x](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-085x.toon))

## 2026.8.7 - 2026-08-07

### Other

- Gate CI on strict tracked pm project health ([pm-linear-9848](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-9848.toon))

## 2026.8.4 - 2026-08-04

### Other

- Resolve pm-changelog to the release that derives release dates in UTC ([pm-linear-hrda](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-hrda.toon))

## 2026.8.3 - 2026-08-03

### Dependencies

- Bump pm-changelog from 2026.7.25 to 2026.7.29 ([#54](https://github.com/unbraind/pm-linear/pull/54))
- Bump @types/node from 26.1.1 to 26.1.2 ([#55](https://github.com/unbraind/pm-linear/pull/55))

## 2026.7.29 - 2026-07-29

### Added

- Enforce a real coverage gate by running tests against TypeScript sources ([pm-linear-v618](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-v618.toon))

### Other

- Adopt pm-cli 2026.7.29 ([pm-linear-vp1l](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-vp1l.toon))

## 2026.7.28 - 2026-07-28

### Other

- Adopt pm-cli 2026.7.28 and migrate activation tests to the real SDK harness ([pm-linear-itg9](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-itg9.toon))
- Eliminate all source any with real Linear GraphQL and SDK handler types ([pm-linear-pfmo](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-pfmo.toon))
- Adopt pm-cli 2026.7.27 ([pm-linear-zntu](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-zntu.toon))

## 2026.7.27 - 2026-07-27

### Removed

- Adopt pm-cli 2026.7.26 typed authoring contracts and remove the any-cast defineExtension shim ([pm-linear-9j2g](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-9j2g.toon))

## 2026.7.26 - 2026-07-26

### Other

- Enable governance duplicate-detection advisory mode and adopt pm-cli 2026.7.25 ([pm-linear-0iye](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-0iye.toon))

### Closed

- Closed: Documented install command fails: pm install github.com/unbraind/pm-linear cannot resolve an entry file ([pm-linear-ga1c](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-ga1c.toon))

### Dependencies

- Bump pm-changelog from 2026.7.24 to 2026.7.25 ([#44](https://github.com/unbraind/pm-linear/pull/44))

## 2026.7.25 - 2026-07-25

### Other

- Adopt --respect-item-release in changelog scripts and bump pm-changelog to 2026.7.24 ([pm-linear-ge9y](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-ge9y.toon))

## 2026.7.23 - 2026-07-23

### Other

- Adopt pm field-aware merge driver for multi-agent branch-merge safety ([pm-linear-1llj](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-1llj.toon))

### Closed

- Closed: Recommend pm merge reconcile (2026.7.22) over raw history-repair in Multi-agent merge safety docs ([pm-linear-3ifi](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-3ifi.toon))

## 2026.7.22 - 2026-07-22

No changes.

## 2026.7.21 - 2026-07-21

### Added

- Add opt-in --atomic to linear import/sync via SDK commitItemMutations ([pm-linear-nvt5](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-nvt5.toon))

## 2026.7.19 - 2026-07-19

### Dependencies

- Bump pm-changelog from 2026.7.11 to 2026.7.18 ([#35](https://github.com/unbraind/pm-linear/pull/35))
- Bump @unbrained/pm-cli from 2026.7.11 to 2026.7.18 ([#34](https://github.com/unbraind/pm-linear/pull/34))
- Bump actions/setup-node from 6 to 7 ([#33](https://github.com/unbraind/pm-linear/pull/33))

## 2026.7.13 - 2026-07-13

### Dependencies

- Bump pm-changelog from 2026.7.10 to 2026.7.11 ([#32](https://github.com/unbraind/pm-linear/pull/32))
- Bump @unbrained/pm-cli from 2026.7.10 to 2026.7.11 ([#31](https://github.com/unbraind/pm-linear/pull/31))

## 2026.7.11 - 2026-07-11

### Added

- Full pm ecosystem production pass for pm-linear ([pm-linear-p6lk](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-p6lk.toon))

### Other

- Harden release bun-verify so registry-mirror lag cannot block the GitHub release ([pm-linear-oe0z](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-oe0z.toon))

### Closed

- Closed: state filter is applied client-side after --limit, under-returning on large teams ([pm-linear-zczw](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-zczw.toon))

## 2026.7.10 - 2026-07-10

No changes.

## 2026.7.7 - 2026-07-07

No changes.

## 2026.7.6 - 2026-07-06

### Fixed

- Fix release CI ordering (publish-before-tag) ([pm-linear-hqip](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-hqip.toon))

### Other

- Align Node engine with pm CLI runtime ([pm-linear-g7jd](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-g7jd.toon))
- Regenerate CHANGELOG after pm close item ([pm-linear-jixz](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-jixz.toon))

## 2026.6.14 - 2026-06-14

No changes.

## 2026.6.13 - 2026-06-13

No changes.

## 2026.6.10-1 - 2026-06-10

No changes.

## 2026.6.10 - 2026-06-09

No changes.

## 2026.6.9 - 2026-06-09

### Added

- Round-trip Linear estimate and cycle on export ([pm-linear-2xj5](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-2xj5.toon))

## 2026.6.8 - 2026-06-08

No changes.

## 2026.6.7 - 2026-06-07

### Added

- Import Linear estimate and customer context tags ([pm-linear-82dn](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-82dn.toon))

### Other

- Harden release readiness checks ([pm-linear-rrsg](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-rrsg.toon))
- Align package dependencies to pm CLI/SDK 2026.6.6 ([pm-linear-eehh](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/chores/pm-linear-eehh.toon))

## 2026.6.5 - 2026-06-05

### Fixed

- Persist Linear assignee+cycle on import, fix --status-map export-preview casing, isolate per-item export-push failures ([pm-linear-lkhf](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-lkhf.toon))

## 2026.6.4 - 2026-06-04

### Added

- Export priority/labels/dueDate + --project-map import tagging ([pm-linear-g0c1](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-g0c1.toon))

## 2026.6.3-1 - 2026-06-03

### Added

- Unit tests for new pure fns + README + manifest capability review + release ([pm-linear-ced8](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-ced8.toon))
- Deep enhancement: offline dry-run plans, --map field mapping, validate diagnostics, push-on-write hook ([pm-linear-oa21](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-oa21.toon))

## 2026.6.3 - 2026-06-03

### Added

- SDK-capability enhancement: idempotent sync, preflight, bidirectional status mapping, export updates ([pm-linear-ikwo](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-ikwo.toon))

### Changed

- Exporter update + bidirectional status mapping + dry-run ([pm-linear-75yf](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-75yf.toon))
- Idempotent import: update existing pm items matched on linear_id ([pm-linear-xp5j](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-xp5j.toon))

### Fixed

- Fix unusable --no-preflight-network escape hatch on sync (declare flag) ([pm-linear-n0e7](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-n0e7.toon))

### Other

- Push-on-write hook (opt-in, hooks capability) mirroring pm writes to Linear ([pm-linear-wp4n](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-wp4n.toon))
- linear validate diagnostics command (--json, no secret leak) ([pm-linear-l2oo](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-l2oo.toon))
- Field-mapping depth + generic --map linearField=pmField (pure, both directions) ([pm-linear-1pl0](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-1pl0.toon))
- Offline --dry-run: build+print GraphQL query/variables + export mutations, no network ([pm-linear-6u39](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-6u39.toon))
- Step 0: verify activation healthy (doctor deep, command run, missing-creds clean) ([pm-linear-40k5](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-40k5.toon))
- Tests + functional fixtures + manifest/README ([pm-linear-swdk](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-swdk.toon))
- HTTP robustness: timeout + rate-limit/429 backoff retry ([pm-linear-cj68](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-cj68.toon))
- Import filters: assignee + label GraphQL filter clauses ([pm-linear-rnf2](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-rnf2.toon))
- preflight capability: validate LINEAR_API_KEY + API reachability ([pm-linear-u8ed](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-u8ed.toon))
- Production-readiness audit 2026-05-28 ([pm-linear-usug](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-usug.toon))

## 2026.6.2 - 2026-06-02

### Added

- Adopt full SDK capability surface (linear importer/exporter + schema fields + flags) ([pm-linear-du0a](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-du0a.toon))

## 2026.6.1 - 2026-06-01

### Fixed

- linear sync threw plain Error (no exitCode) → runtime double-invocation ([pm-linear-sn60](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-sn60.toon))

## 2026.5.31 - 2026-05-31

No changes.

## 2026.5.30 - 2026-05-30

No changes.

## 2026.5.29 - 2026-05-29

### Added

- Hands-on functional test pass 2026-05-29 (real data) ([pm-linear-kj99](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/features/pm-linear-kj99.toon))

### Closed

- Closed: issues with dueDate use --due-date which pm create rejects (exit 2) ([pm-linear-hyc6](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-hyc6.toon))
- Closed: no GraphQL pagination: --limit \> 250 silently truncates ([pm-linear-92kd](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-92kd.toon))
- Closed: sync failures return {success:false} instead of throwing -\> exit 0 ([pm-linear-da0d](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-da0d.toon))
- Closed: dry-run/limit flags read kebab keys; --dry-run silently writes ([pm-linear-g30q](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/issues/pm-linear-g30q.toon))

## 2026.5.28 - 2026-05-28

### Added

- Add publish retry + provenance fallback to release workflow ([pm-linear-iowz](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-iowz.toon))

## 2026.5.27 - 2026-05-27

### Added

- Add bun-install verification to release workflow ([pm-linear-fwwx](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-fwwx.toon))

## 2026.5.26 - 2026-05-26

### Fixed

- ci: fix release workflow step ordering ([pm-linear-wnw3](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-wnw3.toon))

### Other

- Release readiness hardening for pm-linear ([pm-linear-fdc8](https://github.com/unbraind/pm-linear/blob/main/.agents/pm/tasks/pm-linear-fdc8.toon))
