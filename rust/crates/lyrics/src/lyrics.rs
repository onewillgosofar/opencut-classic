use bridge::export;
use serde::{Deserialize, Serialize};

pub const MAX_WORDS_PER_CAPTION: usize = 8;
pub const DEFAULT_PAUSE_BREAK_MS: i64 = 450;
pub const MIN_CUE_DURATION_MS: i64 = 40;

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(from_wasm_abi, into_wasm_abi))]
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricCue {
    pub id: String,
    pub text: String,
    pub start_ms: i64,
    pub end_ms: i64,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub confidence: Option<f64>,
}

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(from_wasm_abi, into_wasm_abi))]
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CaptionGroup {
    pub id: String,
    pub cue_ids: Vec<String>,
}

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(from_wasm_abi, into_wasm_abi))]
#[derive(Clone, Debug, Deserialize, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricTimeline {
    pub cues: Vec<LyricCue>,
    pub groups: Vec<CaptionGroup>,
}

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(into_wasm_abi))]
#[derive(Clone, Debug, Eq, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricValidation {
    pub valid: bool,
    pub error: Option<String>,
}

/// Every spoken word owns one non-empty, non-overlapping interval.
pub fn validate_cues(cues: &[LyricCue]) -> Result<(), String> {
    let mut previous_end = 0;
    for (index, cue) in cues.iter().enumerate() {
        if cue.id.trim().is_empty() { return Err(format!("Cue {} has no id", index + 1)); }
        if cue.text.trim().is_empty() { return Err(format!("Cue {} has no text", index + 1)); }
        if cue.start_ms < 0 { return Err(format!("Cue '{}' starts before zero", cue.text)); }
        if cue.end_ms - cue.start_ms < MIN_CUE_DURATION_MS {
            return Err(format!("Cue '{}' is shorter than {}ms", cue.text, MIN_CUE_DURATION_MS));
        }
        if index > 0 && cue.start_ms < previous_end {
            return Err(format!("Cue '{}' overlaps the previous word", cue.text));
        }
        previous_end = cue.end_ms;
    }
    Ok(())
}

/// Cuts only between words, honoring pauses and the eight-word visual cap.
pub fn build_caption_groups(cues: &[LyricCue], pause_break_ms: i64) -> Vec<CaptionGroup> {
    if cues.is_empty() { return Vec::new(); }
    let mut groups = Vec::new();
    let mut current = Vec::new();
    let pause_break_ms = pause_break_ms.max(0);
    for (index, cue) in cues.iter().enumerate() {
        current.push(cue.id.clone());
        let next = cues.get(index + 1);
        let pause_break = next.map(|next_cue| next_cue.start_ms - cue.end_ms >= pause_break_ms).unwrap_or(false);
        if current.len() == MAX_WORDS_PER_CAPTION || ends_sentence(&cue.text) || pause_break || next.is_none() {
            groups.push(CaptionGroup { id: format!("caption-{}", groups.len() + 1), cue_ids: std::mem::take(&mut current) });
        }
    }
    groups
}

/// Moves a shared edge without allowing either adjacent word to collapse.
pub fn trim_shared_boundary(cues: &mut [LyricCue], left_cue_index: usize, requested_boundary_ms: i64) -> Result<i64, String> {
    let right_cue_index = left_cue_index.checked_add(1).ok_or_else(|| "Boundary index overflow".to_string())?;
    if right_cue_index >= cues.len() { return Err("A boundary needs two adjacent words".to_string()); }
    let minimum = cues[left_cue_index].start_ms + MIN_CUE_DURATION_MS;
    let maximum = cues[right_cue_index].end_ms - MIN_CUE_DURATION_MS;
    if minimum > maximum { return Err("The selected words leave no movable boundary".to_string()); }
    let boundary = requested_boundary_ms.clamp(minimum, maximum);
    cues[left_cue_index].end_ms = boundary;
    cues[right_cue_index].start_ms = boundary;
    Ok(boundary)
}

/// Splits a caption after the named word, never through a spoken word.
pub fn split_caption_group(groups: &mut Vec<CaptionGroup>, group_id: &str, split_after_cue_id: &str) -> Result<(), String> {
    let index = groups.iter().position(|group| group.id == group_id).ok_or_else(|| "Caption group was not found".to_string())?;
    let split_at = groups[index].cue_ids.iter().position(|cue_id| cue_id == split_after_cue_id).ok_or_else(|| "Selected word is not in this caption".to_string())? + 1;
    if split_at == groups[index].cue_ids.len() { return Err("A caption cannot end with an empty group".to_string()); }
    let right_ids = groups[index].cue_ids.split_off(split_at);
    let right_id = format!("{}-b", groups[index].id);
    groups.insert(index + 1, CaptionGroup { id: right_id, cue_ids: right_ids });
    Ok(())
}

fn ends_sentence(text: &str) -> bool { text.trim_end().ends_with(['.', '!', '?']) }

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(from_wasm_abi))]
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ValidateLyricCuesOptions { pub cues: Vec<LyricCue> }

#[export]
pub fn validate_lyric_cues(ValidateLyricCuesOptions { cues }: ValidateLyricCuesOptions) -> LyricValidation {
    match validate_cues(&cues) {
        Ok(()) => LyricValidation { valid: true, error: None },
        Err(error) => LyricValidation { valid: false, error: Some(error) },
    }
}

#[cfg_attr(feature = "wasm", derive(tsify_next::Tsify))]
#[cfg_attr(feature = "wasm", tsify(from_wasm_abi, into_wasm_abi))]
#[derive(Deserialize, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct BuildCaptionGroupsOptions { pub cues: Vec<LyricCue>, pub pause_break_ms: Option<i64> }

#[export]
pub fn build_lyric_caption_groups(BuildCaptionGroupsOptions { cues, pause_break_ms }: BuildCaptionGroupsOptions) -> Vec<CaptionGroup> {
    build_caption_groups(&cues, pause_break_ms.unwrap_or(DEFAULT_PAUSE_BREAK_MS))
}

#[cfg(test)]
mod tests {
    use super::*;
    fn cue(id: &str, text: &str, start_ms: i64, end_ms: i64) -> LyricCue {
        LyricCue { id: id.to_string(), text: text.to_string(), start_ms, end_ms, confidence: Some(0.98) }
    }
    #[test]
    fn rejects_overlapping_or_collapsed_cues() {
        assert!(validate_cues(&[cue("1", "ich", 0, 120), cue("2", "bin", 100, 230)]).is_err());
        assert!(validate_cues(&[cue("1", "ich", 0, 20)]).is_err());
    }
    #[test]
    fn groups_words_without_splitting_any_word() {
        let cues = vec![cue("1", "Ich", 0, 120), cue("2", "war", 140, 240), cue("3", "lang", 260, 380), cue("4", "weg", 400, 520), cue("5", "und", 1000, 1100), cue("6", "komme", 1120, 1250)];
        let groups = build_caption_groups(&cues, 400);
        assert_eq!(groups.len(), 2);
        assert_eq!(groups[0].cue_ids, vec!["1", "2", "3", "4"]);
        assert_eq!(groups[1].cue_ids, vec!["5", "6"]);
    }
    #[test]
    fn applies_eight_word_line_cap() {
        let cues = (0..9).map(|index| cue(&index.to_string(), "word", index * 100, index * 100 + 60)).collect::<Vec<_>>();
        let groups = build_caption_groups(&cues, 9999);
        assert_eq!(groups.len(), 2); assert_eq!(groups[0].cue_ids.len(), MAX_WORDS_PER_CAPTION); assert_eq!(groups[1].cue_ids.len(), 1);
    }
    #[test]
    fn trimming_moves_only_the_shared_edge() {
        let mut cues = vec![cue("1", "ich", 100, 240), cue("2", "bin", 240, 420)];
        assert_eq!(trim_shared_boundary(&mut cues, 0, 330).unwrap(), 330);
        assert_eq!((cues[0].end_ms, cues[1].start_ms), (330, 330));
        assert_eq!(trim_shared_boundary(&mut cues, 0, 999).unwrap(), 380);
    }
    #[test]
    fn splitting_happens_between_words() {
        let mut groups = vec![CaptionGroup { id: "caption-1".to_string(), cue_ids: vec!["1".to_string(), "2".to_string(), "3".to_string()] }];
        split_caption_group(&mut groups, "caption-1", "2").unwrap();
        assert_eq!(groups[0].cue_ids, vec!["1", "2"]); assert_eq!(groups[1].cue_ids, vec!["3"]);
    }
}
