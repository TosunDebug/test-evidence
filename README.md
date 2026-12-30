# TestEvidence

[![CI](https://github.com/TosunDebug/test-evidence/actions/workflows/ci.yml/badge.svg)](https://github.com/TosunDebug/test-evidence/actions/workflows/ci.yml) [![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](https://github.com/TosunDebug/test-evidence/blob/main/LICENSE)

Catch a passing test result that no longer belongs to the code in front of you. After the [quick start](#quick-start) record, one edit to the source is enough (output shortened):

```text
# The test passed and was recorded. Then a tracked file changed.
$ npx --no-install test-evidence verify ../evidence/unit-001
{
  "status": "not_accepted",
  ...
  "issues": [
    "STALE_WORKTREE"
  ],
  "counts": {
    "passed": 1,
  ...
```

Record a trusted test command, its JUnit or TAP results, and the Git working tree actually observed around execution. Verify the saved artifacts later and make missing, stale, imported, skipped, and failing evidence visible.

**This is an evidence ledger, not a proof that software is correct.** Its hashes detect changes relative to an editable manifest. They are not signatures or protection against someone rewriting the manifest and artifacts together.

## Quick start

Requires Node.js 22 or 24 and Git. Use a repository with at least one commit. The first release supports ordinary regular files; source symlinks and submodules need a future explicit binding strategy.

Git output must be valid UTF-8. Invalid filename bytes cause an `UNSUPPORTED_GIT_ENCODING` error instead of producing an incomplete source binding.

Install the [npm package](https://www.npmjs.com/package/@tosundebug/test-evidence). Keep `--no-install` on every `npx` call so a missing local binary cannot resolve an unrelated registry package.

```sh
npm install --save-dev @tosundebug/test-evidence
node -e "const fs = require('node:fs'); fs.copyFileSync('node_modules/@tosundebug/test-evidence/examples/demo.test.js', 'test-evidence-demo.mjs', fs.constants.COPYFILE_EXCL)"
```

Keep `node_modules/` in `.gitignore`.

Create `evidence.config.json` in your repository. The second command copies the bundled demo test into the repository without overwriting an existing file.

```json
{
  "version": 1,
  "commands": {
    "unit": {
      "executable": "node",
      "args": ["--test", "--test-reporter=tap", "test-evidence-demo.mjs"],
      "format": "tap",
      "timeoutMs": 60000
    }
  },
  "requirements": [
    { "id": "DEMO-1", "command": "unit", "tests": ["tap:an example assertion is observed"] }
  ]
}
```

Run the configured command with explicit authorization.

```sh
npx --no-install test-evidence run unit --config evidence.config.json --out ../evidence/unit-001 --allow-run
npx --no-install test-evidence verify ../evidence/unit-001
npx --no-install test-evidence report ../evidence/unit-001 --format markdown
```

Verification should show `accepted` with one passing demo assertion. To record results for your project, replace the demo path with your test file and update the requirement to match your test ID in `results.json`.

Use a new output directory for every invocation. Evidence must be outside the source repository so recording evidence does not change the source fingerprint. Existing output directories are never overwritten. This command is intentionally an exact configuration entry, not a free-form shell string. `node` uses the current Node executable; other executables require absolute paths. On Windows, invoke JavaScript tools through `node` and their script path, rather than a `.cmd` or `.bat` wrapper.

The test command's **stdout must contain a complete TAP or JUnit report**. Send unrelated diagnostics to stderr. A command that exits zero but produces no usable tests is not accepted.

## What the result means

| Observation | Default verification |
| --- | --- |
| Complete command, exit zero, passing report, stable current source | `accepted` |
| Failed test, test error or nonzero command exit | `not_accepted` |
| No tests, malformed report, truncated output, timeout or interruption | `not_accepted` |
| Skipped or TODO/not-run tests | `not_accepted` |
| Different current HEAD or working-tree contents | `not_accepted` |
| Imported report whose execution was not observed | `not_accepted` |
| Explicit required test identity is missing | `not_accepted`; requirement test is `not_run` |

`verify --allow-skipped` explicitly accepts skipped tests, but does not allow TODO/not-run tests or override unmet requirements. `verify --allow-imported` permits assessment of an imported report; the output continues to say `origin: imported` and `observed_at_import_not_test_execution`. It does not manufacture execution provenance.

`accepted` means the selected policy accepted the inspected evidence. It is not test coverage, source correctness, a deployment approval, or a human review.

## Exact requirements

Run once and inspect `results.json` for stable test IDs. Map those exact IDs to requirements:

```json
{
  "version": 1,
  "commands": {
    "unit": {
      "executable": "node",
      "args": ["--test", "--test-reporter=tap", "test/example.test.js"],
      "format": "tap"
    }
  },
  "requirements": [
    { "id": "REQ-1", "command": "unit", "tests": ["tap:preserves an existing record"] }
  ]
}
```

TAP IDs use the parser's full leaf name. JUnit IDs are `junit:` followed by a JSON array of suite names, class name, and case name. Distinct suites are distinct identities. Duplicate identities are reported as ambiguous. This tool does not infer requirements or code coverage from names or a Git diff.

`verify --config FILE` evaluates a supplied current requirement map, including requirements for commands that were not run. Saved per-command requirements are used when that option is omitted. Only `passed` and explicitly permitted `skipped` states can satisfy a requirement.

The Markdown report lists each configured test identity and observed status under its requirement so missing tests can be identified without inspecting JSON.

## Import existing reports

```sh
npx --no-install test-evidence import --input results.xml --format junit --out ../evidence/import-001
npx --no-install test-evidence verify ../evidence/import-001
```

Imports never run commands. They record the repository observed at import time, normalize the report, and label the origin. A successful import operation is not successful execution verification. The original XML/TAP bytes are hashed in memory; only a redacted normalized result is retained. The original report is not copied into the evidence directory.

## Red and green comparison

```sh
npx --no-install test-evidence compare ../evidence/red-001 ../evidence/green-001 \
  --test 'tap:preserves an existing record' \
  --reason 'The original assertion rejected the lost record; the fixed source preserves it.'
```

Comparison requires the same command configuration and runtime, different source snapshots, completed observed executions, a failing red assertion with nonzero exit, a passing green assertion with zero exit, and stable source during each run. Reports must parse successfully. The reason is a **user assertion**; this tool does not determine whether the failure was caused by the intended bug or an unrelated problem. Imported reports cannot qualify.

## Source and runtime limits

The snapshot includes tracked and non-ignored untracked regular files, deleted tracked files, the resolved base/head, HEAD tree, file count and byte fingerprint. `--base REF` also records changed file names between base and head. A dirty working tree is labeled as dirty and bound by its content fingerprint; it is never presented as an unchanged commit.

Ignored files (including `node_modules`), compiler caches, external services, and unrecorded environment are outside this source fingerprint. Runtime metadata records Node version, platform, and architecture. It does not hash an installed dependency tree or capture the entire machine.

Defaults and hard limits:

| Item | Limit |
| --- | --- |
| XML/TAP input | 2 MiB UTF-8 |
| Test cases | 10,000 |
| Test identity / normalized case data | 4,096 characters / 2 MiB total |
| XML depth | 64 |
| Source files | 50,000 |
| Individual / total source bytes | 32 / 128 MiB |
| Command duration | 60 seconds default; 100 ms–300 seconds configurable |
| Combined stdout/stderr | 1 MiB default; 1 KiB–2 MiB configurable |

DOCTYPE is rejected. The XML parser does not fetch external entities. JUnit accepts `testsuite`/`testsuites` documents with named testcases, optional nonnegative durations, and failure/error/skipped children directly inside a testcase. Cases may be inside suites or directly inside the root `testsuites`, as emitted by Node's JUnit reporter. Each declared `tests`, `failures`, `errors`, `skipped`, or `disabled` total must agree with the corresponding descendant testcase outcomes; `disabled` counts not-run cases. Omitted totals are allowed. Nested totals count each leaf case once. Unsupported or ambiguous report structures are rejected instead of repaired. TAP uses the maintained TAP parser; plan errors, duplicate identities and bailouts do not pass.

Conflicting explicit testcase statuses and result children are unknown. A skipped child cannot turn a not-run or unsupported status into an accepted skip.

CLI operational errors retain an error code and use a fixed explanation instead of printing raw filesystem or subprocess messages. Controlled usage errors retain their actionable instructions.

## Execution and privacy

Only run code you trust. `--allow-run`, an exact configured argv, `shell: false`, and a small inherited environment reduce accidental execution mistakes; **they are not an OS sandbox**. The child retains the current user's filesystem and network permissions. Run untrusted repositories in a separate sandbox or account first.

The child inherits only common path, temporary-directory, locale and OS-location variables, plus `CI=true` and `NO_COLOR=1`. Credentials and other arbitrary environment variables are not forwarded. The CLI does not support an environment override. Put nonsecret test configuration in tracked fixtures.

On timeout, output overflow or interruption, the runner requests termination of its process group on POSIX or its task tree on Windows and records whether the direct child's close was observed. A deliberately detached descendant can escape normal process-tree cleanup; the tool does not certify machine-wide cleanup.

Saved logs and normalized strings receive heuristic redaction for common token, password, authorization and URL credential forms. This is not universal secret or personal-data detection. Do not put secrets in command arguments, test names or reports. Inspect artifacts before sharing. There is no upload, telemetry or hosted service.

## Files and exit codes

An executed record contains `evidence.json`, `results.json`, `stdout.txt`, and `stderr.txt`. Imported records contain the two JSON files. Artifacts are created exclusively and hashed; verification checks the exact allowlisted artifact names, lengths, hashes, normalized counts and source binding.

The versioned manifest contract is published in `schemas/evidence-v1.schema.json` and checked during verification with Ajv's JSON Schema 2020-12 validator. No report can supply or load its own validation schema.

| Exit code | Meaning |
| --- | --- |
| `0` | Requested operation succeeded under its stated policy |
| `1` | Evidence not accepted, incomplete/failed import, or unsupported red-green comparison |
| `2` | Usage, configuration, file, Git, or integrity error |
| `130` | Interrupted run recorded |

API functions are available as ESM exports. See `src/index.js` for the small public surface. The CLI and manifest schema are versioned with the package; this pre-1.0 API may evolve.

## Development

```sh
npm ci --ignore-scripts
npm run check
npm test
node src/cli.js run demo --config examples/evidence.config.json --out ../demo-evidence-001 --allow-run
```

The demo must run in a committed Git checkout. The tests create isolated synthetic repositories and verify negative as well as positive outcomes. Hosted CI is configured for Windows/Linux and Node 22/24. A configured workflow is not a claim that its jobs have run; release evidence records the actual results.

AI assistance was used to implement and review this project. Independent automated review is not human approval.

[Türkçe kullanım rehberi](https://github.com/TosunDebug/test-evidence/blob/main/docs/TR.md) · [Trust model](https://github.com/TosunDebug/test-evidence/blob/main/docs/TRUST.md) · [Contributing](https://github.com/TosunDebug/test-evidence/blob/main/CONTRIBUTING.md)

The [GitHub Action wrapper](https://github.com/TosunDebug/test-evidence/blob/main/docs/ACTION.md) verifies existing records with read-only permissions. Pin it to a reviewed full source SHA. Marketplace availability and hosted wrapper validation are separate release checks.

## Paid companion

[Evidence Desk](https://tools.webboss.com.tr/tools/evidence-desk) is a separate paid product. Compare JUnit XML before and after a change. See deleted tests, fewer assertions and new skips, and fail the build from the command line. Sales are not open yet. This repository stays free under the MIT license.
