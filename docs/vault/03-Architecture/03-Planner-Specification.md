# Planner Specification

Limit the response menu to six actions and three uncertain groups with one observation epoch. Share initial decisions across indistinguishable histories. Select floor-feasible policies by worst-case unmet people-hours, cost, reassignment then stable ID.

[[00-Home]]

The water-plan.v1 entry point accepts one district, up to two equipped crews, six response actions, one inspection, three correlated edge groups, eight trajectories and four distinct observation labels. Each origin has dedicated capacity and operator-supplied water demand. The route menu permits eight paths per origin/destination pair and 64 edges per path. Durations are integer seconds; directed connectivity and restriction overlap are checked for the full traversal. Staffed sites supply reachable intervals. Candidate crews load at the depot and a delivery becomes available after setup. Committed crews enter at their supplied availability time and destination.

Enumerate one joint initial epoch and at most one follow-up per crew. A common command uses a fixed route and timing safe across compatible worlds. Stopping and waiting require certified safe nodes. No new command interrupts a commitment. Search returns the top three within the menu plus the best inspected and unconditional alternatives when absent, bounded by 10,000 evaluated policies and a four-second default time budget. Deadline coverage is throughput-supported population at the deadline, or the final interval's left limit when it coincides with the horizon. A zero-stock interval supports nobody. Finite-stock integration uses exact fractions. The exercise replay does not establish district calibration or production latency.
