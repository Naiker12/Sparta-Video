const SYSTEM_BASE: &str = include_str!("../../../shared/prompts/system-base.md");
const MODE_CREATE: &str = include_str!("../../../shared/prompts/mode-create.md");
const MODE_EDIT: &str = include_str!("../../../shared/prompts/mode-edit.md");
const DEPTH_CONCISE: &str = include_str!("../../../shared/prompts/depth-concise.md");
const DEPTH_BALANCED: &str = include_str!("../../../shared/prompts/depth-balanced.md");
const DEPTH_DEEP: &str = include_str!("../../../shared/prompts/depth-deep.md");

/// Builds the full system prompt with static instructions first (prompt-caching friendly)
/// and dynamic project context at the end.
pub fn build_system_prompt(mode: &str, depth: &str, project_context: &str) -> String {
    let mode_instruction = if mode == "create" {
        MODE_CREATE.trim()
    } else {
        MODE_EDIT.trim()
    };
    let depth_instruction = match depth {
        "concise" => DEPTH_CONCISE.trim(),
        "deep" => DEPTH_DEEP.trim(),
        _ => DEPTH_BALANCED.trim(),
    };
    format!(
        "{} {mode_instruction} {depth_instruction}\n\nContexto del proyecto seleccionado para esta solicitud:\n{project_context}",
        SYSTEM_BASE.trim(),
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn static_instructions_precede_dynamic_context() {
        let prompt = build_system_prompt("edit", "balanced", "Proyecto: Demo");
        let base_idx = prompt.find("Eres Sparta AI").unwrap();
        let mode_idx = prompt.find("EDITAR PROYECTO").unwrap();
        let ctx_idx = prompt.find("Proyecto: Demo").unwrap();
        assert!(base_idx < mode_idx);
        assert!(mode_idx < ctx_idx);
    }
}
