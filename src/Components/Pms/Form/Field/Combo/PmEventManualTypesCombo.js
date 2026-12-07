import getComponentFromType from '../../../../../Functions/getComponentFromType.js';

function PmEventManualTypesCombo(props) {
	const PmEventTypesCombo = getComponentFromType('PmEventTypesCombo');
	return <PmEventTypesCombo
				reference="PmEventManualTypesCombo"
				uniqueRepository={true}
				usePermissions={true}
				baseParams={{
					'conditions[pm_event_types__is_manual]': true
				}}

				{...props}
			/>;
}

export default PmEventManualTypesCombo;