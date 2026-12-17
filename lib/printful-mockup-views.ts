export type MockupViewSource = {
    placement: string;
    mockup_url: string;
    extra?: Array<{ title?: string; option?: string; option_group?: string; url: string }>;
};

export type MockupView = { url: string; label: string; option: string; optionGroup: string };

function labelFor(option: string, optionGroup: string, placement: string) {
    if (option && optionGroup) return `${option} · ${optionGroup}`;
    if (option) return option;
    if (optionGroup) return optionGroup;
    return placement.replaceAll('_', ' ');
}

export function uniqueMockupViews(mockups: MockupViewSource[]) {
    const candidates = mockups.flatMap(mockup => [
        ...(mockup.extra ?? []).map(extra => ({
            url: extra.url,
            option: extra.option ?? extra.title ?? '',
            optionGroup: extra.option_group ?? '',
            placement: mockup.placement,
        })),
        { url: mockup.mockup_url, option: '', optionGroup: '', placement: mockup.placement },
    ]);
    const seen = new Set<string>();
    return candidates.filter(candidate => {
        if (!candidate.url || seen.has(candidate.url)) return false;
        seen.add(candidate.url);
        return true;
    }).map(candidate => ({
        url: candidate.url,
        option: candidate.option,
        optionGroup: candidate.optionGroup,
        label: labelFor(candidate.option, candidate.optionGroup, candidate.placement),
    }));
}
