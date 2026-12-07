# Integration correction

SSH account add now reports the missing relay configuration before writing a relay identity. The new recovery-socket test reproduced the previous identity error and passed with the fix.

The account-move crash fixture now explicitly uses its test relay in the child process. Before the fixture change, all eight crash cases returned HTTP 503 before reaching the simulated crash. After the change, all eight reached their crash points and passed the original recovery assertions. The isolated account-move suite passed 29 tests with one platform skip. The relay uses an in-memory socket and account requests use a loopback fake.

The production correction and the test fixture were independently reviewed. The original review is recorded in the issue report and at the previous PR head.
