### Fixed
- Plugin settings deleted after a recorded legacy migration stay deleted. An ambiguous older partial
  migration preserves current settings and explains how to recover missing files manually. An empty
  unmarked destination is treated as a first migration, so files deleted under older versions may return.
