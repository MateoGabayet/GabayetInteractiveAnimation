export type FabricState = { bend: number; bendVelocity: number; sway: number; swayVelocity: number };
export const RESTING_FABRIC: FabricState = { bend: 0, bendVelocity: 0, sway: 0, swayVelocity: 0 };

export function stepFabric(state: FabricState, horizontalSpeed: number, verticalSpeed: number, seconds: number): FabricState {
    const elapsed = Math.max(0, Math.min(seconds, .05));
    const steps = Math.max(1, Math.ceil(elapsed / .008));
    const delta = elapsed / steps;
    let { bend, bendVelocity, sway, swayVelocity } = state;
    const horizontal = Math.max(-12, Math.min(12, horizontalSpeed));
    const vertical = Math.max(-12, Math.min(12, verticalSpeed));
    for (let step = 0; step < steps; step++) {
        bendVelocity += (-30 * bend - 6.5 * bendVelocity + horizontal * 2.4) * delta;
        swayVelocity += (-46 * sway - 7 * swayVelocity + horizontal * 1.1 + vertical * 2.1) * delta;
        bend += bendVelocity * delta;
        sway += swayVelocity * delta;
    }
    return { bend, bendVelocity, sway, swayVelocity };
}
