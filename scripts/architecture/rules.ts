/**
 * モジュール間の import 辺に依存規則を適用する。
 *
 * - 判定は入力だけで行い、型だけの辺にも同じ規則を適用する。
 */
import type { ModuleGraph, ImportEdge } from "./import-graph"
import { libLayerOf } from "./lib-layers"
import { regionOf } from "./regions"

/**
 * 規則の一覧（規則の単一の正）。`RuleId` はここから導き、許容リスト（allowlist.ts）も
 * この一覧を import する。
 */
export const RULE_IDS = [
    "layer",
    "uiInLib",
    "cycle",
    "crossRegionRelative",
    "relativeDepth",
    "jsExtension",
    "libLayer",
    "utilShared",
    "typesLeaf",
    "typesOnly",
] as const

export type RuleId = (typeof RULE_IDS)[number]

export type Violation = {
    ruleId: RuleId
    from: string
    specifier: string
    message: string
}

const REACT_PACKAGE = /^react(-|\/|$)/

const violation = (
    ruleId: RuleId,
    edge: ImportEdge,
    message: string,
): Violation => ({
    ruleId,
    from: edge.from,
    specifier: edge.specifier,
    message,
})

/** 上位層（pages → lib → util）の向きに反する辺を見つける（R1）。 */
const layerRule = (edge: ImportEdge): Violation | null => {
    if (edge.target.kind !== "module") return null
    const to = edge.target.path
    if (
        edge.from.startsWith("src/lib/") &&
        (to.startsWith("src/components/") || to.startsWith("src/pages/"))
    ) {
        return violation(
            "layer",
            edge,
            "lib は components・pages を import しない（依存の向き）",
        )
    }
    if (
        edge.from.startsWith("src/util/") &&
        (to.startsWith("src/lib/") ||
            to.startsWith("src/components/") ||
            to.startsWith("src/pages/"))
    ) {
        return violation(
            "layer",
            edge,
            "util は上位層（lib・components・pages）を import しない",
        )
    }
    return null
}

/** lib から React 系のパッケージへの辺を見つける（R2）。 */
const uiInLibRule = (edge: ImportEdge): Violation | null => {
    if (!edge.from.startsWith("src/lib/") || edge.target.kind !== "package")
        return null
    if (!REACT_PACKAGE.test(edge.target.name)) return null
    return violation(
        "uiInLib",
        edge,
        "lib は UI のパッケージ（react 系）に依存しない",
    )
}

/** 領域をまたぐ相対 import を見つける（R4a）。 */
const crossRegionRelativeRule = (edge: ImportEdge): Violation | null => {
    if (edge.target.kind !== "module") return null
    const relative =
        edge.specifier.startsWith("./") || edge.specifier.startsWith("../")
    if (!relative) return null
    if (regionOf(edge.from) === regionOf(edge.target.path)) return null
    return violation(
        "crossRegionRelative",
        edge,
        "領域をまたぐ import は @/ で書く",
    )
}

/** `../` が 3 段以上の相対 import を見つける（R4b）。 */
const relativeDepthRule = (edge: ImportEdge): Violation | null => {
    const depth = edge.specifier
        .split("/")
        .filter(segment => segment === "..").length
    if (depth < 3) return null
    return violation("relativeDepth", edge, "../ は 3 段未満にする")
}

/** 拡張子 `.js` を付けた、src 内のモジュールへの import を見つける（R4c）。 */
const jsExtensionRule = (edge: ImportEdge): Violation | null => {
    if (edge.target.kind !== "module") return null
    if (!edge.specifier.endsWith(".js")) return null
    return violation("jsExtension", edge, "拡張子は付けない（方式の統一）")
}

/**
 * 基盤の領域から業務の領域への import を見つける（R5）。
 * 業務 → 基盤・基盤どうし・業務どうしは対象外。`src/lib/` の外との辺も対象外。
 */
const libLayerRule = (edge: ImportEdge): Violation | null => {
    if (edge.target.kind !== "module") return null
    const to = edge.target.path
    if (libLayerOf(edge.from) !== "基盤") return null
    if (libLayerOf(to) !== "業務") return null
    return violation("libLayer", edge, "基盤は業務を import しない（層の逆流）")
}

/**
 * 型の領域（`src/types/`）から、型の領域の外のモジュールまたはパッケージへの辺を見つける。
 * 型は葉で、外へ依存しない。型だけの辺（`import type`）も数える。
 */
const typesLeafRule = (edge: ImportEdge): Violation | null => {
    if (!edge.from.startsWith("src/types/")) return null
    if (
        edge.target.kind === "module" &&
        edge.target.path.startsWith("src/types/")
    )
        return null
    return violation(
        "typesLeaf",
        edge,
        "型（src/types/）は外のモジュール・パッケージを import しない（型は葉）",
    )
}

const RULES = [
    layerRule,
    uiInLibRule,
    crossRegionRelativeRule,
    relativeDepthRule,
    jsExtensionRule,
    libLayerRule,
    typesLeafRule,
]

/** R1・R2・R4a・R4b・R4c・R5・型の葉の規則の違反を、辺の順序のまま返す。 */
export const evaluateImportRules = (graph: ModuleGraph): Violation[] => {
    const found: Violation[] = []
    for (const edge of graph.edges) {
        for (const rule of RULES) {
            const hit = rule(edge)
            if (hit) found.push(hit)
        }
    }
    return found
}
