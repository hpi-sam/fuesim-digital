import type { WritableDraft } from 'immer';
import { produce } from 'immer';
import type { ParticipantKey } from '../../exercise-keys.js';
import type { ExerciseState } from '../../state.js';
import { newExerciseState } from '../../state.js';
import { newPersonnelFromTemplate, type Personnel } from '../personnel.js';
import { defaultPersonnelTemplates } from '../../data/default-state/personnel-templates.js';
import { lookupReducerFor } from '../../store/action-reducers/action-reducers.js';
import { newMapPositionAt } from '../utils/position/map-position.js';
import { newNoPosition } from '../utils/position/no-position.js';
import { currentCoordinatesOf } from '../utils/position/position-helpers.js';
import { newMapCoordinatesAt } from '../utils/position/map-coordinates.js';
import { newImageProperties } from '../utils/image-properties.js';
import { uuid } from '../../utils/uuid.js';
import { isPersonnelAssigned } from '../../state-helpers/technical-challenge-assignment.js';
import { newTechnicalChallengeFromTemplate } from './technical-challenge-template.js';
import type { TechnicalChallenge } from './technical-challenge.js';
import {
    type Guard,
    type StateMachine,
    type StateMachineState,
    type Task,
    type TaskGuard,
    type Timer,
    type TimerGuard,
    type Transition,
    currentStateOf,
    getTaskProgress,
    newTechnicalChallengeState,
} from './state-machine.js';

const seconds = (n: number) => n * 1000;
const simulateSecond = produce((draftState: WritableDraft<ExerciseState>) => {
    lookupReducerFor('[Exercise] Tick').reducer(draftState, {
        type: '[Exercise] Tick',
        tickInterval: seconds(1),
        patientUpdates: [],
        refreshTreatments: true,
    });
});
function simulateSeconds(exercise: ExerciseState, n: number): ExerciseState {
    let next = exercise;
    for (let i = 0; i < n; i++) {
        next = simulateSecond(next);
    }
    return next;
}

const personnelA = newPersonnel();
const personnelB = newPersonnel();
function newPersonnel() {
    return newPersonnelFromTemplate(
        defaultPersonnelTemplates.san,
        uuid(),
        'no-vehicle',
        newNoPosition()
    );
}

/** An exercise at time 0 with {@link personnelA} and {@link personnelB} and no challenges */
const baseExercise: ExerciseState = produce(
    newExerciseState('123456' as ParticipantKey),
    (draftState) => {
        draftState.personnel[personnelA.id] = personnelA;
        draftState.personnel[personnelB.id] = personnelB;
    }
);

function newTask(name: string, totalDuration: number): Task {
    return { id: uuid(), name, totalDuration };
}

function newTimer(name: string, totalDuration: number): Timer {
    return { id: uuid() as Timer['id'], name, totalDuration };
}

function isDone(task: Task): TaskGuard {
    return { type: 'taskGuard', minProgress: 1, taskId: task.id };
}

function isExpired(timer: Timer): TimerGuard {
    return { type: 'timerGuard', minProgress: 1, timerId: timer.id };
}

function transitionTo(target: StateMachineState, guard: Guard): Transition {
    return { targetState: target.id, guard };
}

const image = newImageProperties('/assets/blue_car_burning.png', 100, 1);
function newState(
    title: string,
    {
        tasks = [],
        transitions = [],
    }: { tasks?: Task[]; transitions?: Transition[] } = {}
): StateMachineState {
    return newTechnicalChallengeState(
        title,
        image,
        transitions,
        tasks.map((task) => task.id)
    );
}

function addChallengeTo(
    exercise: ExerciseState,
    {
        initial,
        states,
        tasks = [],
        timers = [],
    }: {
        initial: StateMachineState;
        states: StateMachineState[];
        tasks?: Task[];
        timers?: Timer[];
    }
): { exercise: ExerciseState; challenge: TechnicalChallenge } {
    const machineId = uuid() as StateMachine['id'];
    const challenge: TechnicalChallenge = {
        ...newTechnicalChallengeFromTemplate(
            {
                type: 'technicalChallengeTemplate',
                id: uuid(),
                name: 'Test technical challenge',
                image,
                primaryStateMachineId: machineId,
                stateMachines: {
                    [machineId]: {
                        id: machineId,
                        name: 'Test',
                        initialStateId: initial.id,
                        states: Object.fromEntries(
                            states.map((state) => [state.id, state])
                        ),
                        tasks: Object.fromEntries(
                            tasks.map((task) => [task.id, task])
                        ),
                        timers: Object.fromEntries(
                            timers.map((timer) => [timer.id, timer])
                        ),
                    },
                },
            },
            exercise.currentTime
        ),
        position: newMapPositionAt(newMapCoordinatesAt(0, 0)),
    };
    return {
        challenge,
        exercise: produce(exercise, (draftState) =>
            lookupReducerFor(
                '[TechnicalChallenge] Create technical challenge'
            ).reducer(draftState, {
                type: '[TechnicalChallenge] Create technical challenge',
                technicalChallenge: challenge,
            })
        ),
    };
}

// query / actions helpers

function stateMachineIn(
    exercise: ExerciseState,
    challenge: TechnicalChallenge
): StateMachine {
    return exercise.technicalChallenges[challenge.id]!.stateMachines[
        challenge.primaryStateMachineId
    ]!;
}

function currentStateTitle(
    exercise: ExerciseState,
    challenge: TechnicalChallenge
): string {
    return currentStateOf(stateMachineIn(exercise, challenge)).title;
}

function timeSpentOn(
    exercise: ExerciseState,
    challenge: TechnicalChallenge,
    task: Task
): number {
    return getTaskProgress(task.id, stateMachineIn(exercise, challenge))
        .timeSpent;
}

function isAssigned(
    exercise: ExerciseState,
    challenge: TechnicalChallenge,
    personnel: Personnel
): boolean {
    return isPersonnelAssigned(
        personnel.id,
        exercise.technicalChallenges[challenge.id]!
    );
}

function assign(
    exercise: ExerciseState,
    challenge: TechnicalChallenge,
    personnel: Personnel,
    task: Task
): ExerciseState {
    return produce(exercise, (draftState) =>
        lookupReducerFor(
            '[TechnicalChallenge] Assign a personnel to technical challenge'
        ).reducer(draftState, {
            type: '[TechnicalChallenge] Assign a personnel to technical challenge',
            technicalChallengeId: challenge.id,
            stateMachineId: challenge.primaryStateMachineId,
            personnelId: personnel.id,
            taskId: task.id,
            targetPosition: currentCoordinatesOf(challenge),
        })
    );
}

describe('Tasks', () => {
    const extinguishFire = newTask('extinguishFire', seconds(10));
    const rescuePatient = newTask('rescuePatient', seconds(10));

    const rescued = newState('rescued');
    const extinguished = newState('extinguished', {
        tasks: [rescuePatient],
        transitions: [transitionTo(rescued, isDone(rescuePatient))],
    });
    const burning = newState('burning', {
        tasks: [extinguishFire, rescuePatient],
        transitions: [transitionTo(extinguished, isDone(extinguishFire))],
    });

    const { exercise, challenge } = addChallengeTo(baseExercise, {
        initial: burning,
        states: [burning, extinguished, rescued],
        tasks: [extinguishFire, rescuePatient],
    });

    it('should not progress without assigned personnel', () => {
        const afterOneSecond = simulateSecond(exercise);

        expect(timeSpentOn(afterOneSecond, challenge, extinguishFire)).toBe(0);
        expect(timeSpentOn(afterOneSecond, challenge, rescuePatient)).toBe(0);
    });

    it('should progress with assigned personnel and trigger their transition once done', () => {
        const assigned = assign(
            exercise,
            challenge,
            personnelA,
            extinguishFire
        );

        const afterOneSecond = simulateSecond(assigned);
        expect(timeSpentOn(afterOneSecond, challenge, extinguishFire)).toBe(
            seconds(1)
        );
        expect(timeSpentOn(afterOneSecond, challenge, rescuePatient)).toBe(0);
        expect(currentStateTitle(afterOneSecond, challenge)).toBe(
            burning.title
        );

        const afterTenSeconds = simulateSeconds(assigned, 10);
        expect(timeSpentOn(afterTenSeconds, challenge, extinguishFire)).toBe(
            seconds(10)
        );
        expect(timeSpentOn(afterTenSeconds, challenge, rescuePatient)).toBe(0);
        expect(currentStateTitle(afterTenSeconds, challenge)).toBe(
            extinguished.title
        );
    });

    it('should release their personnel once done', () => {
        const aWorking = assign(
            exercise,
            challenge,
            personnelA,
            extinguishFire
        );
        const bothWorking = assign(
            simulateSecond(aWorking),
            challenge,
            personnelB,
            rescuePatient
        );

        const fireExtinguished = simulateSeconds(bothWorking, 9);
        expect(currentStateTitle(fireExtinguished, challenge)).toBe(
            extinguished.title
        );
        expect(isAssigned(fireExtinguished, challenge, personnelA)).toBeFalse();
        expect(isAssigned(fireExtinguished, challenge, personnelB)).toBeTrue();

        const patientRescued = simulateSecond(fireExtinguished);
        expect(currentStateTitle(patientRescued, challenge)).toBe(
            rescued.title
        );
        expect(isAssigned(patientRescued, challenge, personnelB)).toBeFalse();
    });
});

describe('Timers', () => {
    const rescuePatient = newTask('rescuePatient', seconds(10));

    const fireSpreads = newTimer('fireSpreads', seconds(30));
    const carBurnsOut = newTimer('carBurnsOut', seconds(60));

    const burnedOut = newState('burnedOut');
    const spreading = newState('spreading', {
        transitions: [transitionTo(burnedOut, isExpired(carBurnsOut))],
    });
    const burning = newState('burning', {
        tasks: [rescuePatient],
        transitions: [transitionTo(spreading, isExpired(fireSpreads))],
    });

    const addFireTo = (exerciseToAddTo: ExerciseState) =>
        addChallengeTo(exerciseToAddTo, {
            initial: burning,
            states: [burning, spreading, burnedOut],
            tasks: [rescuePatient],
            timers: [fireSpreads, carBurnsOut],
        });
    const { exercise, challenge } = addFireTo(baseExercise);

    it('should trigger their transition once expired', () => {
        expect(currentStateTitle(exercise, challenge)).toBe(burning.title);
        const shouldBeSpreading = simulateSeconds(exercise, 30);
        expect(currentStateTitle(shouldBeSpreading, challenge)).toBe(
            spreading.title
        );
        expect(
            currentStateTitle(simulateSeconds(shouldBeSpreading, 30), challenge)
        ).toBe(burnedOut.title);
    });

    it('should run from the creation of the challenge, not from the start of the exercise', () => {
        const alreadyRunning = simulateSeconds(baseExercise, 60);
        const lateFire = addFireTo(alreadyRunning);

        expect(currentStateTitle(lateFire.exercise, lateFire.challenge)).toBe(
            burning.title
        );
        expect(
            currentStateTitle(
                simulateSeconds(lateFire.exercise, 29),
                lateFire.challenge
            )
        ).toBe(burning.title);
        expect(
            currentStateTitle(
                simulateSeconds(lateFire.exercise, 30),
                lateFire.challenge
            )
        ).toBe(spreading.title);
    });

    it('should release personnel whose task the new state no longer offers', () => {
        const assignedTooLate = assign(
            simulateSeconds(exercise, 29),
            challenge,
            personnelA,
            rescuePatient
        );
        expect(isAssigned(assignedTooLate, challenge, personnelA)).toBeTrue();

        const fireSpread = simulateSecond(assignedTooLate);
        expect(currentStateTitle(fireSpread, challenge)).toBe(spreading.title);
        expect(isAssigned(fireSpread, challenge, personnelA)).toBeFalse();
    });
});

describe('andGuard', () => {
    it('should only be fulfilled once all sub-guards are', () => {
        const task = newTask('task', seconds(10));
        const timer = newTimer('timer', seconds(30));
        const state2 = newState('state2');
        const state1 = newState('state1', {
            tasks: [task],
            transitions: [
                transitionTo(state2, {
                    type: 'andGuard',
                    guards: [isDone(task), isExpired(timer)],
                }),
            ],
        });
        const { exercise, challenge } = addChallengeTo(baseExercise, {
            initial: state1,
            states: [state1, state2],
            tasks: [task],
            timers: [timer],
        });
        const assigned = assign(exercise, challenge, personnelA, task);

        expect(
            currentStateTitle(simulateSeconds(assigned, 29), challenge)
        ).toBe(state1.title);
        expect(
            currentStateTitle(simulateSeconds(assigned, 30), challenge)
        ).toBe(state2.title);
    });
});

describe('notGuard', () => {
    it('should be fulfilled when the wrapped guard is not', () => {
        const task = newTask('task', seconds(10));
        const state2 = newState('state2');
        const state1 = newState('state1', {
            transitions: [
                transitionTo(state2, {
                    type: 'notGuard',
                    guard: isDone(task),
                }),
            ],
        });
        const { exercise, challenge } = addChallengeTo(baseExercise, {
            initial: state1,
            states: [state1, state2],
            tasks: [task],
        });

        expect(currentStateTitle(simulateSecond(exercise), challenge)).toBe(
            state2.title
        );
    });

    it('should not be fulfilled when the wrapped guard is', () => {
        const task = newTask('task', seconds(1));
        const state3 = newState('state3');
        const state2 = newState('state2', {
            transitions: [
                transitionTo(state3, {
                    type: 'notGuard',
                    guard: isDone(task),
                }),
            ],
        });
        const state1 = newState('state1', {
            tasks: [task],
            transitions: [transitionTo(state2, isDone(task))],
        });
        const { exercise, challenge } = addChallengeTo(baseExercise, {
            initial: state1,
            states: [state1, state2, state3],
            tasks: [task],
        });
        const taskFulfilled = simulateSecond(
            assign(exercise, challenge, personnelA, task)
        );
        expect(currentStateTitle(taskFulfilled, challenge)).toBe(state2.title);

        expect(
            currentStateTitle(simulateSecond(taskFulfilled), challenge)
        ).toBe(state2.title);
    });
});
