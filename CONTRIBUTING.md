# Contributing

Keep changes focused on evidence correctness, usable diagnostics and explicit limitations. Include a reproducible synthetic example and tests for changed behavior. Do not include real credentials, production reports or private repository contents.

Run `npm ci --ignore-scripts`, `npm run check`, and `npm test` on a supported Node version. Changes to evidence semantics need negative cases that would catch a false acceptance. Include affected manifest and CLI compatibility in the change description.

AI assistance is permitted when disclosed. Contributors are responsible for their changes and evidence. Automated review must not be described as human review. Be clear about commands actually run and platforms not tested.
