/**
 * Tests dependency rules for modules under `src/types/`.
 *
 * - Uses fixed graphs; `npm run test:imports` checks the repository source tree.
 */
import { describe, expect, it } from "vitest"
import type {
    ImportEdge,
    ModuleGraph,
} from "../../../scripts/architecture/import-graph"
import { evaluateImportRules } from "../../../scripts/architecture/rules"

/** `from` から `specifier` の import 辺を作る。target はモジュールまたはパッケージ。 */
const edgeTo = (
    from: string,
    target:
        { kind: "module"; path: string } | { kind: "package"; name: string },
    typeOnly = false,
): ImportEdge => ({
    from,
    specifier: target.kind === "module" ? target.path : target.name,
    typeOnly,
    target,
})

/** 辺から fixture のグラフを作る。モジュールは辺の from と to から集める。 */
const graphOf = (edges: ImportEdge[]): ModuleGraph => {
    const modules = new Set<string>()
    for (const edge of edges) {
        modules.add(edge.from)
        if (edge.target.kind === "module") modules.add(edge.target.path)
    }
    return { modules: [...modules].sort(), edges, unresolved: [] }
}

const typesLeafViolations = (edges: ImportEdge[]) =>
    evaluateImportRules(graphOf(edges)).filter(v => v.ruleId === "typesLeaf")

describe("Type dependency rule", () => {
    it("reports a dependency from a type module to a library module", () => {
        const found = typesLeafViolations([
            edgeTo("src/types/a.ts", { kind: "module", path: "src/lib/x.ts" }),
        ])
        expect(found).toEqual([
            {
                ruleId: "typesLeaf",
                from: "src/types/a.ts",
                specifier: "src/lib/x.ts",
                message: expect.any(String),
            },
        ])
    })

    it("reports a dependency from a type module to a utility module", () => {
        const found = typesLeafViolations([
            edgeTo("src/types/a.ts", { kind: "module", path: "src/util/y.ts" }),
        ])
        expect(found).toHaveLength(1)
        expect(found[0]).toMatchObject({
            ruleId: "typesLeaf",
            from: "src/types/a.ts",
        })
    })

    it("reports a dependency from a type module to a package", () => {
        const found = typesLeafViolations([
            edgeTo("src/types/a.ts", { kind: "package", name: "zod" }),
        ])
        expect(found).toHaveLength(1)
        expect(found[0]).toMatchObject({
            ruleId: "typesLeaf",
            from: "src/types/a.ts",
            specifier: "zod",
        })
    })

    it("counts type-only import edges as violations", () => {
        const found = typesLeafViolations([
            edgeTo(
                "src/types/a.ts",
                { kind: "module", path: "src/lib/x.ts" },
                true,
            ),
        ])
        expect(found).toHaveLength(1)
    })

    it("allows dependencies between type modules", () => {
        const found = typesLeafViolations([
            edgeTo("src/types/a.ts", {
                kind: "module",
                path: "src/types/b.ts",
            }),
        ])
        expect(found).toEqual([])
    })

    it("allows dependencies from other modules to type modules", () => {
        const found = typesLeafViolations([
            edgeTo("src/lib/x.ts", { kind: "module", path: "src/types/a.ts" }),
        ])
        expect(found).toEqual([])
    })
})
