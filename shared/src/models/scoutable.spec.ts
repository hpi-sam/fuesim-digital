import { bystanderCategories } from '../data/default-state/patient-templates.js';
import { newMapPositionAt } from './utils/position/map-position.js';
import { newPatientFromTemplate } from './patient-template.js';
import { countPatientsByRealStatus } from './scoutable.js';
import { newPatientStatusCode } from './utils/patient-status-code.js';

describe('countPatientsByRealStatus', () => {
    const category = bystanderCategories[0]!;
    const bystander = newPatientFromTemplate(
        category.patientTemplates[0],
        category.name,
        newMapPositionAt({ x: 0, y: 0 })
    );
    const greenPatient = newPatientFromTemplate(
        category.patientTemplates[0],
        newPatientStatusCode('XAXAXA'),
        newMapPositionAt({ x: 0, y: 0 })
    );

    it('does not count bystanders', () => {
        expect(countPatientsByRealStatus([bystander, greenPatient])).toEqual({
            green: 1,
        });
        expect(countPatientsByRealStatus([bystander])).toEqual({});
    });
});
