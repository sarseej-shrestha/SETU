import { useState } from "react";
const tasks = [
  "Identify the assigned crew, acknowledgment and next command.",
  "Give physical stock, reserved stock and residual demand with units.",
  "Identify the pending condition and the evidence needed for its branch.",
  "Give the revision, current assignments and assumptions to the incoming coordinator.",
];
const checks = [
  "Wrong crew or assignee",
  "Missed acknowledgment",
  "Wrong branch or stale revision",
  "Incorrect stock or units",
  "Missed residual demand or assumption",
];
export default function StudyTask({
  initialVariant,
}: {
  initialVariant: string;
}) {
  const [task, setTask] = useState(0),
    [mode, setMode] = useState("SETU"),
    [variant, setVariant] = useState(initialVariant),
    [kind, setKind] = useState("rehearsal"),
    [code, setCode] = useState("P1");
  const [start, setStart] = useState<number | null>(null),
    [elapsed, setElapsed] = useState<number | null>(null),
    [errors, setErrors] = useState<string[]>([]),
    [outcome, setOutcome] = useState("completed");
  const frozen = start !== null;
  const record = [
    code,
    kind,
    variant,
    mode,
    task + 1,
    elapsed,
    outcome,
    ...checks.map((c) => Number(errors.includes(c))),
  ].join(",");
  return (
    <details>
      <summary>Timed handover exercise</summary>
      <p>
        Facilitator records only coded task, elapsed time, outcome and
        assignment-error flags. Download before leaving this incident.
      </p>
      <fieldset disabled={frozen}>
        <legend>Trial</legend>
        {(
          [
            ["Participant code", code, setCode, ["P1", "P2"]],
            ["Evidence type", kind, setKind, ["rehearsal", "practitioner"]],
            ["Workflow", mode, setMode, ["SETU", "matched packet"]],
            ["Variant", variant, setVariant, ["A", "B"]],
          ] as const
        ).map(([label, value, update, choices]) => (
          <label key={label}>
            {label}
            <select value={value} onChange={(e) => update(e.target.value)}>
              {choices.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
        ))}
        <label>
          Task number
          <select
            value={task}
            onChange={(e) => setTask(Number(e.target.value))}
          >
            {tasks.map((_, i) => (
              <option key={i} value={i}>
                {i + 1}
              </option>
            ))}
          </select>
        </label>
      </fieldset>
      {!frozen ? (
        <button onClick={() => setStart(performance.now())}>
          Reveal timed task
        </button>
      ) : (
        <p>{tasks[task]}</p>
      )}
      {frozen && elapsed === null && (
        <button
          onClick={() => setElapsed(Math.round(performance.now() - start!))}
        >
          Record answer submitted
        </button>
      )}
      {elapsed !== null && (
        <>
          <p>Elapsed {elapsed} ms</p>
          <label>
            Trial outcome
            <select
              value={outcome}
              onChange={(e) => setOutcome(e.target.value)}
            >
              {["completed", "incomplete", "assisted"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
          {checks.map((c) => (
            <label key={c}>
              <input
                type="checkbox"
                checked={errors.includes(c)}
                onChange={(e) =>
                  setErrors(
                    e.target.checked
                      ? [...errors, c]
                      : errors.filter((x) => x !== c),
                  )
                }
              />
              {c}
            </label>
          ))}
          <a
            download="coded-trial.csv"
            href={
              "data:text/csv;charset=utf-8," +
              encodeURIComponent(
                "code,evidence_type,variant,workflow,task,elapsed_ms,outcome,crew_error,ack_error,branch_error,stock_error,residual_error\n" +
                  record +
                  "\n",
              )
            }
          >
            Download coded trial
          </a>
          <button
            onClick={() => {
              setStart(null);
              setElapsed(null);
              setErrors([]);
              setOutcome("completed");
            }}
          >
            Clear trial
          </button>
        </>
      )}
    </details>
  );
}
