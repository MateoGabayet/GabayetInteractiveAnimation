export type CheckoutDestination = { countryCode: string; stateCode?: string; city: string; postalCode: string };

export type CheckoutCountry = { code: string; name: string; states: string[] };

export function normalizeCountries(countries: Array<{ code: string; name: string; states?: Array<{ code: string; name: string }> | null }>): CheckoutCountry[] {
    return countries
        .filter(country => /^[A-Z]{2}$/.test(country.code) && country.name)
        .map(country => ({ code: country.code, name: country.name, states: (country.states ?? []).map(state => state.code).filter(Boolean) }))
        .sort((left, right) => left.name.localeCompare(right.name));
}

export function validateCheckoutDestination(destination: CheckoutDestination, country?: CheckoutCountry) {
    const countryCode = destination.countryCode.toUpperCase();
    if (!/^[A-Z]{2}$/.test(countryCode)) return 'Choose a country.';
    if (!destination.city.trim() || destination.city.trim().length > 80) return 'Enter a city.';
    if (!destination.postalCode.trim() || destination.postalCode.trim().length > 20) return 'Enter a postal code.';
    if (country?.states.length && !destination.stateCode?.trim()) return 'Enter a state or province for this country.';
    if (destination.stateCode && !/^[A-Z0-9 -]{1,40}$/i.test(destination.stateCode.trim())) return 'Enter a valid state or province.';
    return null;
}
