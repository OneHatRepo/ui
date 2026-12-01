import {
	fixInflector,
	getLastPartOfPath,
	bootstrapRouteWaiters,
	stubWindowOpen,
} from './utilities.js';
import {
	login,
	logout,
	navigateViaTabOrHomeButtonTo,
	clickTab,
} from './navigation_functions.js';
import {
	getDomNode,
	getDomNodes,
	getDomNodeIfExists,
	ifExists,
	verifyElementExists,
} from './dom_functions.js';
import {
	hasRowWithFieldValue,
	getRowWithFieldValue,
	selectGridRowById,
	selectGridRowIfNotAlreadySelectedById,
	verifyGridRecordDoesNotExistByValue,
	verifyGridRecordExistsByValue,
	verifyGridRecordExistsById,
	verifyGridRecordDoesNotExistById,
	verifyGridRowIsSelectedById,
	getModelFromGridName,
	getModelFromGridSelector,
	getIdOfFirstRow,
	getGridRowSelectorById,
} from './grid_functions.js';
import {
	selectTreeNodeById,
	selectTreeNodeIfNotAlreadySelectedById,
	verifyTreeRecordDoesNotExistByValue,
	verifyTreeRecordExistsByValue,
	verifyTreeRecordExistsById,
	verifyTreeRecordDoesNotExistById,
	verifyTreeNodeIsSelectedById,
	getModelFromTreeName,
	getModelFromTreeSelector,
	getTreeNodeSelectorById,
	getFirstRootNode,
} from './tree_functions.js';
import {
	verifyNoErrorBox,
} from './common_functions.js';
import {
	fillForm,
	getFormValues,
} from './form_functions.js';
import {
	clickAddButton,
	clickSaveButton,
	clickEditButton,
	clickDeleteButton,
	clickDuplicateButton,
	clickReloadButton,
	clickCloseButton,
	clickCancelButton,
	clickOkButton,
	clickYesButton,
	clickNoButton,
	clickToEditButtonIfExists,
	clickToViewButton,
	clickToViewButtonIfExists,
	clickTrigger,
	clickButton,
	clickButtonIfExists,
	toFullMode,
	toSideMode,
} from './button_functions.js';
import Inflector from 'inflector-js';
import _ from 'lodash';
const $ = Cypress.$;

export const WINDOWED = 'WINDOWED';
export const INLINE = 'INLINE';
export const SIDE = 'SIDE';
export const FULL = 'FULL';

function getEditorFormSelector(selector, options = {}) {
	const editorSelector = selector + '/editor' + (options.editorReference ? '/' + options.editorReference : '');
	return editorSelector + '/form';
}
function clickInlineButtonIfPresent(formSelector, buttonName, contextName) {
	return clickButtonIfExists(formSelector, buttonName, {
		timeout: 750,
		interval: 100,
		checkDataDisabled: true,
		errorIfDisabled: false,
	}).then((node) => {
		if (!node) {
			cy.log(contextName + ': ' + buttonName + ' not present; inline form likely auto-submitted/closed');
		}
		return node;
	});
}


// Form fields
export function crudCombo(args) {
	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	cy.log('crudCombo');

	const
		fieldName = selector[1].match(/^field-(.*)$/)[1],
		gridSelector = selector[0] + '/' + fieldName + '/grid';
	
	clickTrigger(selector);

	crudWindowedGridRecord({
		selector: gridSelector,
		newData,
		editData,
		schema,
		ancillaryData,
		level: level +1,
		options,
	});

	clickTrigger(selector);
}
export function crudTag(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;
	cy.log('crudTag');

	const
		fieldName = selector[1].match(/^field-(.*)$/)[1],
		comboGridSelector = selector[0] + '/' + fieldName + '/combo/grid',
		flatGridSelector = selector[0] + '/' + fieldName + '/grid';
	
	clickTrigger(selector);

	// When crudding a tag, on edit, re-selecting the row can put up "already selected value" error box.
	// Need to explicitly ignore this, dismiss the error, and continue on

	const
		startedAt = Date.now(),
		timeout = 10000,
		interval = 100,
		resolveGridSelector = () => cy.get('body', { log: false }).then(($body) => {
			if ($body.find('[data-testid="' + comboGridSelector + '"]').length) {
				return comboGridSelector;
			}

			if ($body.find('[data-testid="' + flatGridSelector + '"]').length) {
				return flatGridSelector;
			}

			const dynamicGridTestId = $body
				.find('.dropdownMenu-ModalContent [data-testid$="/grid"]:visible')
				.first()
				.attr('data-testid');
			if (dynamicGridTestId) {
				return dynamicGridTestId;
			}

			if (Date.now() - startedAt >= timeout) {
				cy.log(
					'crudTag: no ancillary CRUD grid found; skipping ancillary CRUD for selectors: '
					+ comboGridSelector
					+ ' or '
					+ flatGridSelector
				);
				return null;
			}

			return cy.wait(interval, { log: false }).then(resolveGridSelector);
		});

	return resolveGridSelector().then((resolvedGridSelector) => {
		if (!resolvedGridSelector) {
			return;
		}

		return cy.get('body', { log: false }).then(($body) => {
			const candidateCrudSelectors = [
				resolvedGridSelector,
				resolvedGridSelector.replace(/\/grid$/, ''),
			];

			const crudSelector = _.find(candidateCrudSelectors, (candidateSelector) => {
				if (!candidateSelector) {
					return false;
				}
				const gridRootSelector = '[data-testid="' + candidateSelector + '"]';
				return $body.find(gridRootSelector + ' [data-testid="addBtn"]').length > 0;
			});

			if (!crudSelector) {
				cy.log('crudTag: resolved selector has no addBtn; skipping ancillary CRUD for ' + resolvedGridSelector);
				return;
			}

			crudWindowedGridRecord({
				selector: crudSelector,
				newData,
				editData,
				schema,
				ancillaryData,
				level: level +1,
				options,
			});
		});
	}).then(() => {
		clickTrigger(selector);
	});
}
export function crudJson(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;
	cy.log('crudJson');

	// do nothing for now
}

// Editor
export function viewPdf(editorSelector, formSelector) {
	ifExists(formSelector, 'viewPdfBtn', (btn) => {
		clickButton(formSelector, 'viewPdfBtn');

		cy.wait(1000); // allow time for modal to render
		const modalSelector = editorSelector + '/chooseFieldsForm';
		clickButton(modalSelector, 'submitBtn');
		cy.wait(1000); // allow time for pdf to download
		cy.get('@windowOpen').should('be.calledWithMatch', /viewModelPdf/);
	});
}
export function emailPdf(editorSelector, formSelector) {
	ifExists(formSelector, 'emailPdfBtn', (btn) => {
		clickButton(formSelector, 'emailPdfBtn');
	
		cy.wait(1000); // allow time for modal to render
		const modalSelector = editorSelector + '/chooseFieldsForm';
		clickButton(modalSelector, 'submitBtn');
		cy.wait(1000); // allow time for new modal to render
	
		// UI now shows the email modal
		fillForm(modalSelector, { email: 'scott@onehat.com', message: 'Sample message', }, { email: 'Input', message: 'TextArea', });
		clickButton(modalSelector, 'submitBtn');
		cy.wait('@emailModelPdf');

		getDomNode('InfoModal')
			.should('exist')
			.should('contain', 'Email sent successfully.');
		clickButton('InfoModal', 'okBtn');
	});
}


// Grid
export function crudWindowedGridRecord(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	cy.log('crudWindowedGridRecord ' + selector);

	const {
		skipView = false,
		skipAdd = false,
		useFirstRowForId = false,
		useId = null,
		skipEdit = false,
		skipDelete = false,
		idObj = null,
	} = options || {};

	getDomNode(selector).scrollIntoView();

	const runCrudById = (id) => {

		cy.log('crudWindowedGridRecord: continue thru CRUD ' + selector);

		// read
		if (!skipView) {
			clickReloadButton(selector);
			cy.wait(1000); // allow time for grid to load
			verifyGridRecordExistsById(selector, id);
		}

		// edit
		if (!skipEdit) {
			editWindowedGridRecord({
				selector,
				fieldValues: editData,
				schema,
				id,
				ancillaryData,
				options,
			});
		}

		// delete
		if (!skipDelete) {
			verifyGridRecordExistsById(selector, id);
			deleteGridRecord(selector, id);
			verifyGridRecordDoesNotExistById(selector, id);
		}
	};

	if (!skipAdd) {
		// add
		addWindowedGridRecord({ // saves the id in @id
			selector,
			fieldValues: newData,
			schema,
			level,
			options,
		});
		cy.get('@id' + level).then((id) => {
			runCrudById(id);
		});
		return;
	}

	// skipAdd = true
	if (useFirstRowForId) {
		// There should already be an existing record to use. Get the id of it
		getIdOfFirstRow(selector).then((id) => {
			runCrudById(id);
		});
		return;
	}

	// see if a useId was provided in the options
	if (!_.isNil(useId)) {
		runCrudById(useId);
		return;
	}

	// see if an idObj with id was provided in the options
	if (!_.isNil(idObj) && !_.isNil(idObj.id)) {
		// If so, run the CRUD operations using the provided idObj.id.
		runCrudById(idObj.id);
		return;
	}

	cy.log('crudWindowedGridRecord: skipAdd was true, useFirstRowForId was false, no options.idObj.id given; skipping id-based phases.');
}
export function crudInlineGridRecord(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		level = 0,
		options = {},
	} = args;

	cy.log('crudInlineGridRecord ' + selector);

	const {
		skipView = false,
		skipAdd = false,
		skipEdit = false,
		skipDelete = false,
		idObj = null,
	} = options || {};

	getDomNode(selector).scrollIntoView();

	const runCrudById = (id) => {

		cy.log('crudInlineGridRecord: continue thru CRUD ' + selector);

		// read
		if (!skipView) {
			clickReloadButton(selector);
			cy.wait(1000); // allow time for grid to load
			verifyGridRecordExistsById(selector, id);
		}

		// edit
		if (!skipEdit) {
			editInlineGridRecord({ 
				selector,
				fieldValues: editData,
				schema,
				id,
				options,
			});
		}

		// delete
		if (!skipDelete) {
			verifyGridRecordExistsById(selector, id);
			deleteGridRecord(selector, id);
			verifyGridRecordDoesNotExistById(selector, id);
		}
	};

	if (!skipAdd) {
		// add
		addInlineGridRecord({ // saves the id in @id
			selector,
			fieldValues: newData,
			schema,
			level,
			options,
		});
		cy.get('@id' + level).then((id) => {
			runCrudById(id);
		});
		return;
	}

	if (!_.isNil(idObj) && !_.isNil(idObj.id)) {
		runCrudById(idObj.id);
		return;
	}

	cy.log('crudInlineGridRecord: skipAdd was true with no options.idObj.id; skipping id-based phases.');
}
export function crudSideGridRecord(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	// NOTE: the 'level' arg allows this fn to be called recursively 
	// and to use the @id alias correctly, keeping track of the level of recursion
	// so the CRUD operations don't step on each other at different levels.

	cy.log('crudSideGridRecord ' + selector);

	const {
		skipView = false,
		skipAdd = false,
		useFirstRowForId = false,
		useId = null,
		skipEdit = false,
		skipDelete = false,
		idObj = null,
	} = options || {};
	
	getDomNode(selector).scrollIntoView();

	const runCrudById = (id) => {

		cy.log('crudSideGridRecord: continue thru CRUD ' + selector);

		// read
		if (!skipView) {
			clickReloadButton(selector);
			cy.wait(1000); // allow time for grid to load
			verifyGridRecordExistsById(selector, id);
		}

		// edit
		if (!skipEdit) {
			editGridRecord({
				selector,
				fieldValues: editData,
				schema,
				id,
				ancillaryData,
				level: 0,
				whichEditor: SIDE,
				options,
			});
		}

		// delete
		if (!skipDelete) {
			verifyGridRecordExistsById(selector, id);
			deleteGridRecord(selector, id);
			verifyGridRecordDoesNotExistById(selector, id);
		}
	};

	if (!skipAdd) {
		// add
		addGridRecord({ // saves the id in @id
			selector,
			fieldValues: newData,
			schema,
			level,
			options,
		});
		cy.get('@id' + level).then((id) => {
			runCrudById(id);
		});
		return;
	}

	// skipAdd = true
	if (useFirstRowForId) {
		// There should already be an existing record to use. Get the id of it
		getIdOfFirstRow(selector).then((id) => {
			runCrudById(id);
		});
		return;
	}

	// see if a useId was provided in the options
	if (!_.isNil(useId)) {
		runCrudById(useId);
		return;
	}

	if (!_.isNil(idObj) && !_.isNil(idObj.id)) {
		runCrudById(idObj.id);
		return;
	}

	cy.log('crudSideGridRecord: skipAdd was true, useFirstRowForId was false, no options.idObj.id given; skipping id-based phases.');
}
export function addGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		level = 0,
		options = {},
	} = args;

	cy.log('addGridRecord ' + selector);

	const
		editorSelector = selector + '/editor' + (options.editorReference ? '/' + options.editorReference : ''),
		viewerSelector = editorSelector + '/viewer',
		formSelector = editorSelector + '/form',
		isRemotePhantomMode = schema.repository.isRemotePhantomMode,
		isInline = !!options.isInline;

	clickAddButton(selector);
	if (isRemotePhantomMode) {
		cy.wait('@addWaiter');
	}
	getDomNode(formSelector).should('exist');

	const saveRequestAlias = 'saveWaiter_' + level + '_' + Date.now();
	cy.intercept('POST', /\/(add|edit)(\/|\?|$)/i).as(saveRequestAlias);

	fillForm(formSelector, fieldValues, schema, level +1);

	if (isInline) {
		cy.wait(650); // allow field autoSubmit debounce to flush before deciding submit strategy
		cy.get('body').then(($body) => {
			let resolvedFormSelector = formSelector;
			const isFormStillOpen = $body.find('[data-testid="' + formSelector + '"]').length > 0;
			if (!isFormStillOpen) {
				const $forms = $body.find('[data-testid$="/editor/form"]');
				if ($forms.length > 0) {
					resolvedFormSelector = $forms.first().attr('data-testid') || formSelector;
				}
			}
			const hasResolvableForm = !!resolvedFormSelector && (
				isFormStillOpen ||
				$body.find('[data-testid="' + resolvedFormSelector + '"]').length > 0
			);
			if (hasResolvableForm) {
				const submitButtonNames = ['saveBtn', 'addBtn', 'addAndCloseBtn', 'addAndNewBtn', 'submitBtn'];
				for (const buttonName of submitButtonNames) {
					const selector = '[data-testid="' + resolvedFormSelector + '"]:first [data-testid="' + buttonName + '"]:first';
					const $button = $body.find(selector).first();
					if ($button.length > 0) {
						cy.wrap($button).click({ force: true });
						return;
					}
				}
				const inputSelector = '[data-testid="' + resolvedFormSelector + '"]:first input:first, [data-testid="' + resolvedFormSelector + '"]:first textarea:first';
				const $input = $body.find(inputSelector).first();
				if ($input.length > 0) {
					cy.wrap($input).type('{enter}', { force: true });
					return;
				}
				cy.log('addGridRecord: inline form open but no submit button or input found; assuming Enter submit in progress');
				return;
			}
			cy.log('addGridRecord: inline form auto-closed after Enter submit');
		});
	} else {
		getDomNode([formSelector, 'saveBtn'])
			.should('not.have.attr', 'data-disabled', 'true')
			.should(($btn) => {
				expect($btn.prop('disabled') || $btn.attr('aria-disabled') === 'true').to.equal(false);
			});
		clickSaveButton(formSelector); // it's labeled 'Add' in the form, but is really the save button
	}

	if (isInline) {
		cy.wait(500);
	} else {
		cy.wait('@' + saveRequestAlias);
	}

	verifyNoErrorBox();

	cy.wait(1000); // allow temp id to be replaced by real one

	// Get and save id of new record
	getDomNode([selector, 'row-selected']).then((row) => {
		const idNode = row[0].closest('[data-id]');
		const testId = idNode && idNode.getAttribute('data-id');
		cy.wrap(testId).should('exist').then((value) => {
			const id = parseInt(value, 10);
			cy.wrap(id).as('id' + level);
		});
	});

}
export function addWindowedGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		level = 0,
		options = {},
	} = args;
	// adds the record as normal, then closes the editor window

	cy.log('addWindowedGridRecord ' + selector);

	addGridRecord({
		selector,
		fieldValues,
		schema,
		level,
		options,
	});

	cy.log('addWindowedGridRecord: close window ' + selector);
	const formSelector = getEditorFormSelector(selector, options);
	clickCloseButton(formSelector);
	cy.wait(500); // allow window to close
	// TODO: Change this to wait until window is closed
}
export function addInlineGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		level = 0,
		options = {},
	} = args;
	// adds the record as normal, then closes the editor window

	cy.log('addInlineGridRecord ' + selector);

	addGridRecord({
		selector,
		fieldValues,
		schema,
		level,
		options: {
			...options,
			isInline: true,
		},
	});

	cy.log('addInlineGridRecord: close window ' + selector);
	const formSelector = getEditorFormSelector(selector, options);
	clickInlineButtonIfPresent(formSelector, 'closeBtn', 'addInlineGridRecord')
		.then((node) => { // NOTE: The inline editor auto-closes when a text field is changed
			if (node) {
				cy.wait(500); // allow window to close
				// TODO: Change this to wait until window is closed
			}
		});
}
export function editGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		id,
		ancillaryData,
		level = 0,
		whichEditor = WINDOWED,
		options = {},
	} = args;
	
	cy.log('editGridRecord ' + selector + ' ' + id);
	
	selectGridRowIfNotAlreadySelectedById(selector, id);

	const
		editorSelector = selector + '/editor' + (options.editorReference ? '/' + options.editorReference : ''),
		viewerSelector = editorSelector + '/viewer',
		formSelector = editorSelector + '/form',
		isInline = !!options.isInline;

	cy.wait(1000); // allow form to re-render after selection churn (we refreshed the new GridRow, and this temporarily deselects and reselects it)

	if (whichEditor === SIDE) {
		cy.log('switch to Edit mode if necessary ' + viewerSelector);
		clickToEditButtonIfExists(viewerSelector);
	} else {
		// windowed or inline editor
		cy.log('click editBtn ' + selector);
		clickEditButton(selector);
	}
	getDomNode(formSelector).should('exist');
	const editRequestAlias = 'editWaiter_' + level + '_' + Date.now();
	cy.intercept('POST', '**/edit**').as(editRequestAlias);

	fillForm(formSelector, fieldValues, schema, level +1);
	
	if (isInline) {
		cy.wait(650); // allow field autoSubmit debounce to flush before deciding submit strategy
		cy.get('body').then(($body) => {
			const isFormStillOpen = $body.find('[data-testid="' + formSelector + '"]').length > 0;
			if (isFormStillOpen) {
				const submitButtonNames = ['saveBtn', 'submitBtn'];
				for (const buttonName of submitButtonNames) {
					const selector = '[data-testid="' + formSelector + '"]:first [data-testid="' + buttonName + '"]:first';
					const $button = $body.find(selector).first();
					if ($button.length > 0) {
						cy.wrap($button).click({ force: true });
						return;
					}
				}
				const inputSelector = '[data-testid="' + formSelector + '"]:first input:first, [data-testid="' + formSelector + '"]:first textarea:first';
				const $input = $body.find(inputSelector).first();
				if ($input.length > 0) {
					cy.wrap($input).type('{enter}', { force: true });
					return;
				}
				cy.log('editGridRecord: inline form open but no submit button or input found; assuming Enter submit in progress');
				return;
			}
			cy.log('editGridRecord: inline form auto-closed after Enter submit');
		});
	} else {
		getDomNode([formSelector, 'saveBtn'])
			.should('not.have.attr', 'data-disabled', 'true')
			.should(($btn) => {
				expect($btn.prop('disabled') || $btn.attr('aria-disabled') === 'true').to.equal(false);
			});
		clickSaveButton(formSelector);
	}
	if (isInline) {
		cy.wait(500);
	} else {
		cy.wait('@' + editRequestAlias);
	}

	verifyNoErrorBox();

	if (whichEditor !== INLINE) {
		viewPdf(editorSelector, formSelector);
		emailPdf(editorSelector, formSelector);
	}

	if (!_.isEmpty(ancillaryData) && !options.skipAncillaryOnAdd) {
		_.each(ancillaryData, (data) => {
			const
				model = data.model,
				Models = fixInflector(Inflector.camelize(Inflector.pluralize(model))),
				gridType = data.gridType,
				schema = data.schema,
				newData = data.newData,
				editData = data.editData,
				ancillaryData = data.ancillaryData,
				options = data.options;
			let ancillaryGridSelector = formSelector + '/' + (gridType || Models + 'GridEditor');
			if (ancillaryGridSelector.match(/^(.*)Side(A|B)(.*)$/)) {
				ancillaryGridSelector = ancillaryGridSelector.replace(/^(.*)Side(A|B)(.*)$/, '$1$3Side$2');
			}
			crudWindowedGridRecord({
				selector: ancillaryGridSelector,
				newData,
				editData,
				schema,
				ancillaryData,
				level: level+1,
				options,
			});
		});
	}
}
export function editWindowedGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		id,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	// edits the record as normal, then closes the editor window

	cy.log('editWindowedGridRecord ' + selector + ' ' + id);
	
	editGridRecord({
		selector,
		fieldValues,
		schema,
		id,
		ancillaryData,
		level,
		whichEditor: WINDOWED,
		options,
	});

	const formSelector = getEditorFormSelector(selector, options);
	clickCloseButton(formSelector);
	cy.wait(500); // allow window to close
	// TODO: Change this to wait until window is closed
}
export function editInlineGridRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		id,
		level = 0,
		options = {},
	} = args;

	// edits the record as normal, then closes the editor window

	cy.log('editInlineGridRecord ' + selector + ' ' + id);
	
	editGridRecord({
		selector,
		fieldValues,
		schema,
		id,
		level,
		whichEditor: INLINE,
		options: {
			...options,
			isInline: true,
		},
	});

	const formSelector = getEditorFormSelector(selector, options);
	clickInlineButtonIfPresent(formSelector, 'closeBtn', 'editInlineGridRecord')
		.then((node) => { // NOTE: The inline editor auto-closes when a text field is changed
			if (node) {
				cy.wait(500); // allow window to close
				// TODO: Change this to wait until window is closed
			}
		});
}
export function deleteGridRecord(selector, id) {
	cy.log('deleteGridRecord ' + selector + ' ' + id);
	
	selectGridRowIfNotAlreadySelectedById(selector, id);
	clickDeleteButton(selector);
	cy.wait(500); // allow confirmation box to appear
	
	// Click OK on confirmation box
	clickYesButton('ConfirmModal');
	cy.wait('@deleteWaiter');

	verifyNoErrorBox();
}
export function switchToEditModeIfNecessary(editorSelector) {
	cy.log('switchToEditModeIfNecessary ' + editorSelector);
	
	getDomNode(editorSelector).then((editor) => {
		const btn = editor.find('.toEditBtn');
		if (btn.length) {
			cy.wrap(btn)
				.click()
				.wait(500); // allow form to switch to edit mode
		}
	});
}
export function switchToViewModeIfNecessary(editorSelector) {
	cy.log('switchToViewModeIfNecessary ' + editorSelector);

	getDomNode(editorSelector).then((editor) => {
		const btn = editor.find('.toViewBtn');
		if (btn.length) {
			cy.wrap(btn)
				.click()
				.wait(500); // allow form to switch to edit mode
		}
	});
}


// Tree
export function crudWindowedTreeRecord(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	cy.log('crudWindowedTreeRecord ' + selector);

	const {
		skipView = false,
		skipAdd = false,
		skipEdit = false,
		skipDelete = false,
		idObj = null,
	} = options || {};

	getDomNode(selector).scrollIntoView();

	const runCrudById = (id) => {

		cy.log('crudWindowedTreeRecord: continue thru CRUD ' + selector);
		
		// read
		if (!skipView) {
			clickReloadButton(selector);
			cy.wait(1000); // allow time for tree to load
			verifyTreeRecordExistsById(selector, id);
		}

		// edit
		if (!skipEdit) {
			editWindowedTreeRecord({
				selector,
				fieldValues: editData,
				schema,
				id,
				ancillaryData,
				level,
				whichEditor: WINDOWED,
				options,
			});
		}

		// delete
		if (!skipDelete) {
			verifyTreeRecordExistsById(selector, id);
			deleteTreeRecord(selector, id);
			verifyTreeRecordDoesNotExistById(selector, id);
		}
	};

	if (!skipAdd) {
		// add
		addWindowedTreeRecord({ // saves the id in @id
			selector,
			fieldValues: newData,
			schema,
			level,
			options,
		});
		cy.get('@id' + level).then((id) => {
			runCrudById(id);
		});
		return;
	}

	if (!_.isNil(idObj) && !_.isNil(idObj.id)) {
		runCrudById(idObj.id);
		return;
	}

	cy.log('crudWindowedTreeRecord: skipAdd was true with no options.idObj.id; skipping id-based phases.');
}
export function crudSideTreeRecord(args) {

	const {
		selector,
		newData,
		editData,
		schema,
		ancillaryData,
		level = 0,
		options = {},
	} = args;

	// NOTE: the 'level' arg allows this fn to be called recursively 
	// and to use the @id alias correctly, keeping track of the level of recursion
	// so the CRUD operations don't step on each other at different levels.
	
	cy.log('crudSideTreeRecord ' + selector);

	const {
		skipView = false,
		skipAdd = false,
		skipEdit = false,
		skipDelete = false,
		idObj = null,
	} = options || {};
	
	getDomNode(selector).scrollIntoView();

	const runCrudById = (id) => {

		// read
		if (!skipView) {
			clickReloadButton(selector);
			cy.wait(1000); // allow time for tree to load
			verifyTreeRecordExistsById(selector, id);
		}

		// edit
		if (!skipEdit) {
			editTreeRecord({
				selector,
				fieldValues: editData,
				schema,
				id,
				ancillaryData,
				level,
				whichEditor: SIDE,
				options,
			});
		}

		// delete
		if (!skipDelete) {
			verifyTreeRecordExistsById(selector, id);
			deleteTreeRecord(selector, id);
			verifyTreeRecordDoesNotExistById(selector, id);
		}
	};

	if (!skipAdd) {
		// add
		addTreeRecord({ // saves the id in @id
			selector,
			fieldValues: newData,
			schema,
			level,
			options,
		});
		cy.get('@id' + level).then((id) => {
			runCrudById(id);
		});
		return;
	}

	if (!_.isNil(idObj) && !_.isNil(idObj.id)) {
		runCrudById(idObj.id);
		return;
	}

	cy.log('crudSideTreeRecord: skipAdd was true with no options.idObj.id; skipping id-based phases.');
}
export function addTreeRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		level = 0,
		options,
	} = args;

	cy.log('addTreeRecord ' + selector);

	const
		treeNodesSelector = selector + '/treeNodes',
		editorSelector = selector + '/editor' + (options.editorReference ? '/' + options.editorReference : ''),
		viewerSelector = editorSelector + '/viewer',
		formSelector = editorSelector + '/form';

	// BEGIN MOD
	// wait until the tree has rendered its root node
	verifyElementExists(treeNodesSelector);
	
	// select the root node
	getFirstRootNode(selector).then((rootNode) => {
		// get the rootNodeId
		const id = rootNode.attr('data-testid').split('-')[1];
		selectTreeNodeIfNotAlreadySelectedById(selector, id)
	});
	// END MOD


	clickAddButton(selector);
	getDomNode(formSelector).should('exist');

	fillForm(formSelector, fieldValues, schema, level +1);
	cy.wait(500); // allow validator to enable save button
	// TODO: Change this to wait until save button is enabled

	let method = 'add';
	if (schema.repository.isRemotePhantomMode) {
		method = 'edit';
	}
	clickSaveButton(formSelector); // it's labeled 'Add' in the form, but is really the save button
	cy.wait('@' + method + 'Waiter');

	verifyNoErrorBox();

	cy.wait(1000); // allow temp id to be replaced by real one

	// Get and save id of new record
	getDomNode([selector, 'node-selected']).then((row) => {
		const idNode = row[0].parentNode; // fragile!
		const testId = idNode && idNode.getAttribute('data-testid');
		cy.wrap(testId).should('exist').then((value) => {
			const id = value.split('-')[1];
			cy.wrap(id).as('id' + level);
		});
	});

}
export function addWindowedTreeRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		level = 0,
		options,
	} = args;

	// adds the record as normal, then closes the editor window

	cy.log('addWindowedTreeRecord ' + selector);

	addTreeRecord({
		selector,
		fieldValues,
		schema,
		level,
		options,
	});

	cy.log('addWindowedTreeRecord: close window ' + selector);
	const formSelector = getEditorFormSelector(selector, options);
	clickCloseButton(formSelector);
	cy.wait(500); // allow window to close
	// TODO: Change this to wait until window is closed
}
export function editTreeRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		id,
		ancillaryData,
		level = 0,
		whichEditor = WINDOWED,
		options,
	} = args;
	
	cy.log('editTreeRecord ' + selector + ' ' + id);
	
	selectTreeNodeIfNotAlreadySelectedById(selector, id);

	const
		editorSelector = selector + '/editor' + (options.editorReference ? '/' + options.editorReference : ''),
		viewerSelector = editorSelector + '/viewer',
		formSelector = editorSelector + '/form';
		
	cy.wait(1000); // allow form to re-render after selection churn (we refreshed the new TreeNode, and this temporarily deselects and reselects it)

	if (whichEditor === SIDE) {
		cy.log('switch to Edit mode if necessary ' + viewerSelector);
		clickToEditButtonIfExists(viewerSelector);
	} else {
		cy.log('click editBtn ' + selector);
		clickEditButton(selector);
	}
	getDomNode(formSelector).should('exist');

	fillForm(formSelector, fieldValues, schema, level +1);
	cy.wait(500); // allow validator to enable save button
	// TODO: Change this to wait until save button is enabled

	clickSaveButton(formSelector);
	cy.wait('@editWaiter');

	verifyNoErrorBox();

	if (whichEditor !== INLINE) {
		viewPdf(editorSelector, formSelector);
		emailPdf(editorSelector, formSelector);
	}

	if (!_.isEmpty(ancillaryData)) {
		_.each(ancillaryData, (data) => {
			const
				model = data.model,
				Models = fixInflector(Inflector.camelize(Inflector.pluralize(model))),
				gridType = data.gridType,
				schema = data.schema,
				newData = data.newData,
				editData = data.editData,
				ancillaryData = data.ancillaryData,
				options = data.options;
			let ancillaryGridSelector = formSelector + '/' + (gridType || Models + 'GridEditor');
			if (ancillaryGridSelector.match(/^(.*)Side(A|B)(.*)$/)) {
				ancillaryGridSelector = ancillaryGridSelector.replace(/^(.*)Side(A|B)(.*)$/, '$1$3Side$2');
			}
			crudWindowedGridRecord({
				selector: ancillaryGridSelector,
				newData,
				editData,
				schema,
				ancillaryData,
				level: level+1,
				options,
			});
		});
	}
	
}
export function editWindowedTreeRecord(args) {

	const {
		selector,
		fieldValues,
		schema,
		id,
		ancillaryData,
		level = 0,
		options,
	} = args;

	// edits the record as normal, then closes the editor window

	cy.log('editWindowedTreeRecord ' + selector + ' ' + id);
	
	editTreeRecord({
		selector,
		fieldValues,
		schema,
		id,
		level,
		ancillaryData,
		whichEditor: WINDOWED,
		options,
	});

	const formSelector = getEditorFormSelector(selector, options);
	clickCloseButton(formSelector);
	cy.wait(500); // allow window to close
	// TODO: Change this to wait until window is closed
}
export function deleteTreeRecord(selector, id) {

	cy.log('deleteTreeRecord ' + selector + ' ' + id);
	
	selectTreeNodeIfNotAlreadySelectedById(selector, id);
	clickDeleteButton(selector);
	cy.wait(500); // allow confirmation box to appear
	
	// Click OK on confirmation box
	clickYesButton('ConfirmModal');
	cy.wait('@deleteWaiter');

	verifyNoErrorBox();
}


// Manager screen
export function runClosureTreeControlledManagerScreenCrudTests(args) {
	// this alias is for backward compatibility.
	return runTreeManagerScreenCrudTests(args);
}
export function runClosureTreeManagerScreenCrudTests(args) {
	// this alias is for backward compatibility.
	return runTreeManagerScreenCrudTests(args);
}
export function runTreeManagerScreenCrudTests(args) {
	return runManagerScreenCrudTests({ ...args, type: 'Tree' });
}
export function runGridManagerScreenCrudTests(args) {
	// This is just an alias, as runManagerScreenCrudTests defaults to 'Grid' type.
	return runManagerScreenCrudTests(args);
}
export function runManagerScreenCrudTests(args) {

	const {
			model,
			schema,
			type = 'Grid',
			newData,
			editData,
			ancillaryData,
			fullIsInline = false,
			isSetup = false,
			options = {},
		} = args,
		Models = fixInflector(Inflector.camelize(Inflector.pluralize(model))),
		url = fixInflector(Inflector.dasherize(Inflector.underscore(Models))),
		managerSelector = '/' + Models + 'Manager',
		typeSelector = managerSelector + '/' + Models + type + 'Editor';

	if (!options.hasOwnProperty('skipFull')) {
		options.skipFull = false;
	}
	if (!options.hasOwnProperty('skipSide')) {
		options.skipSide = false;
	}

	describe(Models + 'Manager', () => {

		beforeEach(function () {
			bootstrapRouteWaiters();
			if (options.preBeforeEach) {
				options.preBeforeEach();
			}
			login();
			cy.restoreLocalStorage();
			cy.url().then((currentUrl) => {
				if (!currentUrl.endsWith(url)) {
					navigateViaTabOrHomeButtonTo(url, isSetup);
				}
			});
			if (options.beforeEach) {
				options.beforeEach();
			}
			stubWindowOpen();
		});
		
		// afterEach(function () {
		// 	cy.saveLocalStorage();
		// 	logout();
		// });
		const crudMethods = {
			crudWindowedGridRecord,
			crudInlineGridRecord,
			crudWindowedTreeRecord,
			crudSideGridRecord,
			crudSideTreeRecord,
		};

		if (!options.skipFull) {
			it('CRUD in full mode', function() {
	
				toFullMode(managerSelector);
				cy.wait(500); // wait for grid to load

				let editorType = 'Windowed';
				if (type === 'Grid' && fullIsInline) {
					editorType = 'Inline';
				}

				const
					methodName = 'crud' + editorType + type + 'Record',
					crudMethod = crudMethods[methodName];

				if (!crudMethod) {
					throw new Error('Unknown CRUD method: ' + methodName);
				}

				crudMethod({
					selector: typeSelector,
					newData,
					editData,
					schema,
					ancillaryData,
					options,
				});
	
			});
		}

		if (!options.skipSide) {
			it('CRUD in side mode', function() {
	
				toSideMode(managerSelector);
				cy.wait(500); // wait for grid to load
	
				const
					methodName = 'crudSide' + type + 'Record', // e.g. 'crudSideGridRecord'
					crudMethod = crudMethods[methodName];
				crudMethod({
					selector: typeSelector,
					newData,
					editData,
					schema,
					ancillaryData,
					options,
				});

			});
		}

	});

}
export function runReportsManagerTests(args) {

	const {
			reportData,
			isSetup = false,
			options = {},
		} = args,
		url = 'reports';

	describe('ReportsManager', () => {

		beforeEach(function () {
			bootstrapRouteWaiters();
			if (options.preBeforeEach) {
				options.preBeforeEach();
			}
			login();
			cy.restoreLocalStorage();
			cy.url().then((currentUrl) => {
				if (!currentUrl.endsWith(url)) {
					navigateViaTabOrHomeButtonTo(url, isSetup);
				}
			});
			if (options.beforeEach) {
				options.beforeEach();
			}
			stubWindowOpen();
		});

		_.each(reportData, (report) => {

			it('Report ' + report.id, function() {

				cy.log('report ' + report.id);

				if (report.hasOwnProperty('tabIx')) {
					clickTab('ReportsManager-reportTabs', report.tabIx);
				}

				const selector = 'Report-' + report.id;

				if (report.fieldValues && !_.isEmpty(report.fieldValues)) {
					fillForm(selector, report.fieldValues, report.schema);
				}

				const timeout = report.timeout || 10000; // default to 10 seconds if not specified

				// Press Excel button
				clickButtonIfExists(selector, 'excelBtn', {
					callback: (node) => {
						cy.wait('@postReportWaiter', { timeout }).then((interception) => {
							expect(interception.response.headers['content-type']).to.include('application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
						});
					},
				});

				// Press PDF button
				clickButtonIfExists(selector, 'pdfBtn', {
					callback: (node) => {
						cy.wait('@postReportWaiter', { timeout }).then((interception) => {
							expect(interception.response.headers['content-type']).to.include('pdf');
						});
					},
				});

			});

		});

	});

}
