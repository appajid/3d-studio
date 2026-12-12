import type { ModelAsset, ObjectNode } from "../create/design";
import type { remeshMesh, simplifyMesh } from "./geometry-client";
import { NumericField } from "./numeric-field";

export type SimplifyDraft = {
  original: ObjectNode;
  operation: "simplify" | "remesh";
  tolerance: number;
  preview?: {
    object: ObjectNode;
    asset: ModelAsset;
    result: NonNullable<Awaited<ReturnType<typeof simplifyMesh | typeof remeshMesh>>>;
    showAfter: boolean;
  };
};

const numbers = new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 });

export function MeshSimplifyEditor({ draft, busy, setDraft, run, apply, close }: {
  draft: SimplifyDraft;
  busy: boolean;
  setDraft: (draft: SimplifyDraft) => void;
  run: () => void;
  apply: () => void;
  close: () => void;
}) {
  const { original, tolerance, preview } = draft;
  const remesh = draft.operation === "remesh";
  return <div className="design-inspection">
    <div className="panel-kicker">{remesh ? "Remesh" : "Simplify mesh"}</div>
    <h2>{original.name}</h2>
    <fieldset disabled={busy}>
      <legend>{remesh ? "Retessellation" : "Simplification"}</legend>
      <NumericField label={remesh ? "Target edge length" : "Surface tolerance"} quantity="length" value={tolerance}
        min={remesh ? 0.1 : 0.001} max={remesh ? 100 : 1}
        onCommit={value => setDraft({ ...draft, tolerance: value, preview: undefined })} />
      <button type="button" onClick={run}>{remesh ? "Preview remesh" : "Preview simplification"}</button>
      {preview && <>
        <dl aria-live="polite">
          <dt>Triangles</dt><dd>{numbers.format(preview.result.beforeTriangles)} → {numbers.format(preview.result.afterTriangles)}</dd>
          {"longestEdgeMm" in preview.result && <><dt>Longest resulting edge</dt>
            <dd>{numbers.format(preview.result.longestEdgeMm)} mm</dd></>}
          <dt>Volume</dt><dd>{numbers.format(preview.result.beforeVolumeMm3)} → {numbers.format(preview.result.volumeMm3)} mm³</dd>
        </dl>
        <div role="group" aria-label="Compare mesh">
          <button type="button" aria-pressed={!preview.showAfter}
            onClick={() => setDraft({ ...draft, preview: { ...preview, showAfter: false } })}>Before</button>
          <button type="button" aria-pressed={preview.showAfter}
            onClick={() => setDraft({ ...draft, preview: { ...preview, showAfter: true } })}>After</button>
        </div>
        <button type="button" onClick={apply}>{remesh ? "Apply remesh" : "Apply simplified mesh"}</button>
      </>}
    </fieldset>
    <button type="button" disabled={busy} onClick={close}>{remesh ? "Close remesh" : "Close simplification"}</button>
  </div>;
}
