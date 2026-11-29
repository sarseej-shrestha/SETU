# Frozen synthetic water-policy comparison

The joint policy accumulated 10.2817 unmet people-hours. Broad inspection accumulated 9.9556. Two other adaptive baselines tied broad inspection in aggregate. The 15% improvement target was missed. The joint policy minimizes worst-case modeled loss and this evaluation measures individual realized trajectories.

| Family | Trajectories | Joint loss (people-hours) | Comparator loss | Mean joint deadline coverage |
|---|---:|---:|---:|---:|
| committed_crew | 6 | 0.93333 | 0.93333 | 0.000 |
| correlated_failures | 6 | 0.93333 | 0.63722 | 0.000 |
| delayed_forecast | 6 | 0.93333 | 0.93333 | 0.000 |
| disconnected | 6 | 0.93333 | 0.93333 | 0.000 |
| duplicate_out_of_order | 6 | 0.32056 | 0.34111 | 1.000 |
| exhausted_stock | 6 | 0.93333 | 0.93333 | 0.000 |
| inaccessible_depot | 6 | 0.93333 | 0.93333 | 0.000 |
| inconclusive | 6 | 0.93333 | 0.93333 | 0.000 |
| inspection_too_slow | 6 | 0.93333 | 0.93333 | 0.000 |
| irrelevant_inspection | 6 | 0.14000 | 0.14000 | 1.000 |
| mid_traversal_closure | 6 | 0.32056 | 0.42000 | 1.000 |
| no_inspection_needed | 6 | 0.14000 | 0.14000 | 1.000 |
| parallel_inspection | 6 | 0.82056 | 0.96667 | 0.651 |
| simple_dispatch_wins | 6 | 0.14000 | 0.14000 | 1.000 |
| unsafe_recovery | 6 | 0.93333 | 0.63722 | 0.000 |

Elapsed in-process joint search p95 on 45 tiny requests was 1.050 ms. The evaluator rejected the three missing-demand requests before dispatch. All 90 scored trajectories passed its independent crew, traversal and stock checks. Complete rows include losses, ties, deadline coverage and runtimes. No practitioner or district holdout evidence has been collected.

Reproduce with `PYTHONPATH=services/engine/src uv run --project services/engine --frozen python evaluation/benchmark.py --output /tmp/setu-policy-results.json`. Timing varies by host.
