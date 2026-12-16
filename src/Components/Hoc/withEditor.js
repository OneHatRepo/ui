import { forwardRef, useContext, useEffect, useState, useRef, } from 'react';
import {
	ADD,
	EDIT,
	DELETE,
	VIEW,
	DUPLICATE,
} from '../../Constants/Commands.js';
import {
	EDITOR_MODE__VIEW,
	EDITOR_MODE__ADD,
	EDITOR_MODE__EDIT,
	EDITOR_TYPE__SIDE,
	EDITOR_TYPE__INLINE,
} from '../../Constants/Editor.js';
import useForceUpdate from '../../Hooks/useForceUpdate.js'
import Button from '../Buttons/Button.js';
import EditorModeContext from '../../Contexts/EditorModeContext.js';
import UiGlobals from '../../UiGlobals.js';
import oneHatData from '@onehat/data';
import getComponentFromType from '../../Functions/getComponentFromType.js';
import extractErrorMessage from '../../Functions/extractErrorMessage.js';
import { withInjectedHocProps } from '../../Functions/internalHocProps.js';
import Inflector from 'inflector-js';
import _ from 'lodash';

const WITH_EDITOR_MARKER = Symbol.for('alreadyHasWithEditor');

export default function withEditor(WrappedComponent, isTree = false) {
	if (WrappedComponent?.[WITH_EDITOR_MARKER]) {
		return WrappedComponent;
	}

	const ComponentWithEditor = forwardRef((props, ref) => {
		const {
				disableWithEditor = false,
				...incomingProps
			} = props;

		if (disableWithEditor) {
			return <WrappedComponent {...incomingProps} ref={ref} isTree={isTree} />;
		}

		const {
				userCanEdit = true, // not permissions, but capability
				userCanView = true,
				canEditorViewOnly = false, // whether the editor can *ever* change state out of 'View' mode
				canProceedWithCrud, // fn returns bool on if the CRUD operation can proceed
				canRecordBeEdited, // fn(selection) returns bool on if the current record(s) can be edited
				canRecordBeDeleted, // fn(selection) returns bool on if the current record(s) can be deleted
				disableAdd = false,
				disableEdit = false,
				disableDelete = false,
				enableMultiDelete = false, // deleting multiple records at once is opt-in only
				disableDuplicate = false,
				disableView = false,
				crudJoinedRecordDirectly = false,
				duplicatesAreDisallowedButCanBeLinked = false,
				joinModel,
				linkDisplayMsg,
				unlinkDisplayMsg,
				waitWhileSaving = false, // when true, show global wait modal while doEditorSave is in-flight
				useRemoteDuplicate = false, // call specific copyToNew function on server, rather than simple duplicate on client
				getDuplicateValues, // fn(entity) to get default values for duplication
				getRecordIdentifier = (selection) => {
					if (selection.length > 1) {
						return 'records?';
					}
					return 'record' + (selection[0].displayValue ? ' "' + selection[0].displayValue + '"' : '') + '?';
				},
				editorType,
				onAdd,
				onBeforeAdd,
				onChange, // any kind of crud change
				onBeforeDelete,
				onBeforeUnlink,
				onDelete,
				onUnlink,
				onSave, // this could also be called 'onEdit'
				onEditorClose,
				newEntityDisplayValue,
				newEntityDisplayProperty, // in case the field to set for newEntityDisplayValue is different from model
				defaultValues,
				editorMode: parentEditorModeProp,
				initialEditorMode = EDITOR_MODE__VIEW,
				stayInEditModeOnSelectionChange = false,
				inheritParentEditorMode = true,
				ignoreGlobalStayInEditModeOnSelectionChange = false,
				navigationIntent,

				// withComponent
				self,

				// parent container
				selectorId,
				selectorSelected,
				selectorSelectedField = 'id',

				// withData
				Repository,

				// withPermissions
				canUser,
				showPermissionsError,

				// withSelection
				selection,
				getSelection,
				setSelection,

				// withAlert
				alert,
				confirm,
				hideAlert,
				showInfo,

				// withModal
				showModal,
				hideModal,
			} = incomingProps,
			parentEditorModeContext = useContext(EditorModeContext),
			forceUpdate = useForceUpdate(),
			listeners = useRef({}),
			editorStateRef = useRef(),
			newEntityDisplayValueRef = useRef(),
			editorModeRef = useRef(initialEditorMode),
			navigationEditorModeRef = useRef(null),
			isIgnoreNextSelectionChangeRef = useRef(false),
			isEditorShownRef = useRef(false),
			isJoinEditorShownRef = useRef(false),
			joinModalIdRef = useRef(null),
			defaultValuesRef = useRef(defaultValues),
			canEditorBeInEditModeRef = useRef(true), // whether the editor is allowed to be in edit mode based on canRecordBeEdited
			[currentRecord, setCurrentRecord] = useState(null),
			[isAdding, setIsAdding] = useState(false),
			[isSaving, setIsSaving] = useState(false),
			[isEditorViewOnly, setIsEditorViewOnly] = useState(canEditorViewOnly), // current state of whether editor is in view-only mode
			[lastSelection, setLastSelection] = useState(),
			requestedNavigationEditorMode = navigationIntent?.type === 'SHOW_RECORD' && navigationIntent.mode === EDITOR_MODE__EDIT ? { id: navigationIntent.id, mode: EDITOR_MODE__EDIT, } : null; // this allows navigation intents to select the matching record and open its editor in EDIT mode.
		if (requestedNavigationEditorMode) {
			navigationEditorModeRef.current = requestedNavigationEditorMode;
		}

		const
			setIsIgnoreNextSelectionChange = (bool) => {
				isIgnoreNextSelectionChangeRef.current = bool;
			},
			getIsIgnoreNextSelectionChange = () => {
				return isIgnoreNextSelectionChangeRef.current;
			},
			setIsEditorShown = (bool) => {
				isEditorShownRef.current = bool;
				forceUpdate();
				if (!bool && onEditorClose) {
					onEditorClose();
				}
			},
			getIsEditorShown = () => {
				return isEditorShownRef.current;
			},
			getDefaultValues = () => {
				return defaultValuesRef.current;
			},
			setDefaultValues = (vals) => {
				defaultValuesRef.current = vals;
			},
			setCanEditorBeInEditMode = (bool) => {
				canEditorBeInEditModeRef.current = bool;
				forceUpdate();
			},
			getCanEditorBeInEditMode = () => {
				return canEditorBeInEditModeRef.current;
			},
			setIsWaitModalShown = (bool) => {
				const
					dispatch = UiGlobals.redux?.dispatch,
					setIsWaitModalShownAction = UiGlobals.systemReducer?.setIsWaitModalShownAction;
				if (setIsWaitModalShownAction) {
					console.log('withEditor:setIsWaitModalShownAction', bool);
					dispatch(setIsWaitModalShownAction(bool));
				}
			},
			setSelectionDecorated = (newSelection) => {
				function doIt() {
					setSelection(newSelection);
				}
				const
					formState = editorStateRef.current,
					selection = getSelection();
				if (!_.isEmpty(formState?.dirtyFields) && newSelection !== selection && getEditorMode() === EDITOR_MODE__EDIT) {
					confirm('This record has unsaved changes. Are you sure you want to cancel editing? Changes will be lost.', doIt);
				} else if (selection && selection[0] && !selection[0].isDestroyed && selection[0].isPhantom) {
					confirm('This new record is unsaved. Are you sure you want to cancel editing? Changes will be lost.', async () => {
						await selection[0].delete();
						doIt();
					});
				} else {
					doIt();
				}
			},
			getListeners = () => {
				return listeners.current;
			},
			setListeners = (obj) => {
				listeners.current = obj;
				// forceUpdate(); // we don't want to get into an infinite loop of renders. Simply directly assign the listeners in every child render
			},
			getEditorMode = () => {
				return editorModeRef.current;
			},
			setEditorMode = (mode) => {
				if (editorModeRef.current !== mode) {
					editorModeRef.current = mode;
					forceUpdate();
				}
			},
			getParentEditorMode = () => {
				const contextMode = parentEditorModeContext?.effectiveEditorMode || null;
				if (contextMode) {
					return contextMode;
				}

				// Some modal implementations break React context boundaries. Fall back to
				// an explicitly-passed parent mode so nested ancillary editors still inherit.
				if (parentEditorModeProp === EDITOR_MODE__ADD) {
					return EDITOR_MODE__EDIT;
				}
				if (parentEditorModeProp === EDITOR_MODE__EDIT || parentEditorModeProp === EDITOR_MODE__VIEW) {
					return parentEditorModeProp;
				}

				return null;
			},
			getInheritedEditorMode = () => {
				if (!inheritParentEditorMode) {
					return null;
				}
				const parentMode = getParentEditorMode();
				if (parentMode === EDITOR_MODE__ADD) {
					return EDITOR_MODE__EDIT;
				}
				if (parentMode === EDITOR_MODE__EDIT || parentMode === EDITOR_MODE__VIEW) {
					return parentMode;
				}
				return null;
			},
			getIsParentSaveLocked = () => {
				return !!parentEditorModeContext?.isAnyAncestorUnsaved;
			},
			getIsCurrentSelectionUnsaved = () => {
				const selection = getSelection();
				if (!selection || selection.length !== 1) {
					return false;
				}
				const record = selection[0];
				if (!record || record.isDestroyed) {
					return false;
				}
				return !!record.isPhantom;
			},
			getJoinRepository = () => {
				if (!crudJoinedRecordDirectly || !joinModel) {
					return null;
				}
				return oneHatData.getRepository(joinModel);
			},
			getJoinPermissionsModel = () => {
				const joinRepository = getJoinRepository();
				return joinRepository?.schema?.permissionsModel || joinRepository?.schema?.name || joinModel;
			},
			getParentRecordId = () => {
				// Ensure there is a selected parent record for the join operation.
				if (_.isEmpty(selectorSelected)) {
					throw Error('Cannot continue: no parent selection was found for join operation.');
				}
				const parentId = selectorSelected?.[selectorSelectedField];
				if (_.isNil(parentId)) {
					throw Error('Cannot continue: parent selection id was not found for join operation.');
				}
				return parentId;
			},
			getJoinFields = () => {
				// delegate join FK inference to Repository so this logic remains consistent across Grid/Tree/SmartEditor entry points.
				const joinFieldsConfig = {
					joinModel,
					parentSelectorId: selectorId,
					currentModelName: Repository?.schema?.name,
					unique: true,
				};
				try {
					return Repository.getJoinFields(joinFieldsConfig);
				} catch (err) {
					throw err;
				}
			},
			getJoinRequestParams = () => {
				// these params are sent at the top-level request payload so backend can
				// auto-create the join row when adding a joined record directly.
				if (!crudJoinedRecordDirectly) {
					return null;
				}
				return {
					autoCreateJoin: true,
					joinModel,
					joinParentId: getParentRecordId(),
				};
			},
			getIsEditorDisabledByParent = () => {
				return getIsParentSaveLocked();
			},
			getIsEditorModeControlledByParent = () => {
				return !!getInheritedEditorMode();
			},
			getNewEntityDisplayValue = () => {
				return newEntityDisplayValueRef.current;
			},
			isJoinDuplicateError = (message = '') => {
				// duplicate module
				// Checks if the error message indicates a duplicate join record.
				if (!duplicatesAreDisallowedButCanBeLinked || !crudJoinedRecordDirectly) {
					return false;
				}
				const loweredMessage = (message || '').toLowerCase();
				return loweredMessage.includes('already exists') || loweredMessage.includes('duplicate');
			},
			showDuplicateRecordAlert = (message = '') => {
				// duplicate module
				// Shows an alert for a duplicate join record.
				alert({
					title: 'Duplicate Record',
					message: message || 'This link already exists.',
					buttons: [
						<Button
							key="linkBtn"
							onPress={async () => {
								hideAlert();
								doEditorClose({ force: true });
								await doLink();
							}}
							icon={null}
							text={linkDisplayMsg || 'Link Existing'}
							className="ml-2"
						/>,
					],
				});
			},
			setNewEntityDisplayValue = (val) => {
				newEntityDisplayValueRef.current = val;
			},
			isSameSelectionIdentity = (previousSelection, nextSelection) => {
				// Compares the id values of two selections to determine if they are the same.
				// This is used to check if the selection has changed in a meaningful way.
				const
					prev = _.isArray(previousSelection) ? previousSelection : [],
					next = _.isArray(nextSelection) ? nextSelection : [];
				if (prev.length !== next.length) {
					return false;
				}
				for (let i = 0; i < prev.length; i++) {
					const
						previousItem = prev[i],
						nextItem = next[i];
					if (previousItem === nextItem) {
						continue;
					}
					let previousId = null,
						nextId = null,
						previousIsPhantom = null,
						nextIsPhantom = null;
					try {
						previousId = previousItem?.id ?? null;
						nextId = nextItem?.id ?? null;
						if (!previousItem?.isDestroyed) {
							previousIsPhantom = !!previousItem?.isPhantom;
						}
						if (!nextItem?.isDestroyed) {
							nextIsPhantom = !!nextItem?.isPhantom;
						}
					} catch (err) {
						return false;
					}
					if (previousId !== nextId) {
						return false;
					}
					if (!_.isNil(previousIsPhantom) && !_.isNil(nextIsPhantom) && previousIsPhantom !== nextIsPhantom) {
						return false;
					}
				}
				return true;
			},
			showViewFallback = async () => {
				// helper for doEdit
				// If the editor is forced into EDIT mode by parent inheritance, 
				// but the child editor cannot actually be in edit mode due to permissions or configuration, 
				// switch the mode to VIEW.

				if (!userCanView) {
					return;
				}
				if (canUser && !canUser(VIEW)) {
					showPermissionsError(VIEW);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				if (editorType === EDITOR_TYPE__INLINE) {
					return;
				}
				const selection = getSelection();
				if (selection.length !== 1) {
					return;
				}
				setIsEditorViewOnly(true);
				setEditorMode(EDITOR_MODE__VIEW);
				setIsEditorShown(true);
				if (getListeners().onAfterView) {
					await getListeners().onAfterView();
				}
			},
			doLink = async () => {
				// kind of like "doAdd", but for a join record.
				// creates the join row and loads it into a SmartEditor.
				// no callbacks/listeners are involved in this flow.
				if (!crudJoinedRecordDirectly) {
					return;
				}
				if (!joinModel) {
					throw Error('joinModel is required when crudJoinedRecordDirectly=true.');
				}
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				const joinPermissionsModel = getJoinPermissionsModel();
				if (canUser && !canUser(ADD, joinPermissionsModel)) {
					showPermissionsError(ADD, joinPermissionsModel);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				if (isTree) {
					throw Error('doLink is not implemented for trees.');
				}


				if (isJoinEditorShownRef.current) {
					return;
				}
				const {
						joinRepository,
						joinIdField,
						parentJoinField,
						childJoinField,
					} = await getJoinFields(),
					parentId = getParentRecordId(),
					addValues = joinRepository.unmapData({
						[parentJoinField]: parentId,
					}),
					joinRecord = await joinRepository.add(addValues, false, true), // isPersisted=false, isDelayedSave=true
					initialRecordId = joinRecord?.actualId || joinRecord?.id;
				if (_.isNil(initialRecordId)) {
					// If we cannot resolve the created id, do not leak the unique repository.
					if (joinRepository?.id) {
						oneHatData.deleteRepository(joinRepository.id);
					}
					throw Error('Could not create join record for link flow.');
				}

				const side = (() => {
					// this anonymous fn determines which side (A or B) the child join field belongs to.
					const
						schema = joinRepository.getSchema(),
						belongsTo = schema?.model?.associations?.belongsTo || [];
					
					if (belongsTo.length < 2) {
						throw new Error('Incomplete join schema metadata.');
					}

					const
						properties = schema.model.properties,
						toSingularToken = (value) => Inflector.underscore(Inflector.singularize(value || '')),
						sideAModel = toSingularToken(belongsTo[0]),
						sideBModel = toSingularToken(belongsTo[1]),
						getFieldModelToken = (fieldName) => {
							if (!fieldName) {
								return '';
							}
							// Prefer mapping (e.g. "contact_id"), then fall back to field name suffix.
							const
								propertyDef = _.find(properties, (property) => property?.name === fieldName),
								mapping = Inflector.underscore(propertyDef?.mapping || ''),
								mappingToken = mapping.match(/([a-z0-9_]+)_id$/)?.[1] || '',
								fieldNameToken = Inflector.underscore(fieldName).match(/__([a-z0-9_]+)_id$/)?.[1] || '';
							return toSingularToken(mappingToken || fieldNameToken);
						},
						fieldMatchesModel = (fieldToken, modelToken) => {
							if (!fieldToken || !modelToken) {
								return false;
							}
							// Allow exact or partial token matches to tolerate singular/plural/compound naming.
							return fieldToken === modelToken || fieldToken.includes(modelToken) || modelToken.includes(fieldToken);
						},

						// Primary rule: childJoinField identifies the ancillary model being edited.
						childModelToken = getFieldModelToken(childJoinField);
					
					if (fieldMatchesModel(childModelToken, sideAModel)) {
						return 'A';
					}
					if (fieldMatchesModel(childModelToken, sideBModel)) {
						return 'B';
					}

					// Fallback rule: if parent field matches A/B, edited side is the opposite.
					const parentModelToken = getFieldModelToken(parentJoinField);
					if (fieldMatchesModel(parentModelToken, sideAModel)) {
						return 'B';
					}
					if (fieldMatchesModel(parentModelToken, sideBModel)) {
						return 'A';
					}

					// Final fallback keeps prior behavior if inference is inconclusive.
					return 'B';
				})();

				const SmartEditor = getComponentFromType('SmartEditor'); // instead of direct import, so we don't have a circular dependency issue
				let isJoinEditorClosed = false,
					linkedRecordIdToSelect = null;
				const
					closeJoinEditor = async () => {
						if (isJoinEditorClosed) {
							return; // Guard against duplicate close paths (modal cancel + editor close).
						}
						isJoinEditorClosed = true;
						if (joinModalIdRef.current) {
							hideModal({ modalId: joinModalIdRef.current, skipModalHooks: true });
						}
						joinModalIdRef.current = null;
						isJoinEditorShownRef.current = false;
						if (joinRepository?.id) {
							// Unique repository is owned by this modal session; always release it.
							oneHatData.deleteRepository(joinRepository.id);
						}
						await Repository.reload();

						if (!_.isNil(linkedRecordIdToSelect)) {
							// SmartEditor created a new link, so select the newly linked record.
							const linkedRecord = Repository.getById(linkedRecordIdToSelect);
							if (linkedRecord && !linkedRecord.isDestroyed) {
								setIsIgnoreNextSelectionChange(true);
								setSelection([linkedRecord]);
							}
						}
					},
					setLinkedRecordIdToSelect = (joinSelection) => {
						// when SmartEditor closes, determine which linked record should be selected next.
						const
							getJoinRecordFieldValue = (joinEntity, fieldName) => {
								if (!joinEntity || !fieldName) {
									return null;
								}
								const directValue = joinEntity[fieldName];
								if (!_.isNil(directValue)) {
									return directValue;
								}
								return joinEntity.getOriginalData?.()?.[fieldName] ?? null;
							},
							normalizeEntityIdValue = (value) => {
								if (_.isNil(value)) {
									return null;
								}
								if (_.isObject(value)) {
									return value.actualId ?? value.id ?? null;
								}
								return value;
							},
							normalizedSelection = _.isArray(joinSelection) ? joinSelection : [joinSelection],
							joinEntity = normalizedSelection[0];
						if (!joinEntity || joinEntity.isDestroyed) {
							return;
						}
						const childId = normalizeEntityIdValue(getJoinRecordFieldValue(joinEntity, childJoinField));
						if (!_.isNil(childId)) {
							linkedRecordIdToSelect = childId;
							return;
						}
						const joinFieldId = normalizeEntityIdValue(getJoinRecordFieldValue(joinEntity, joinIdField));
						if (!_.isNil(joinFieldId)) {
							linkedRecordIdToSelect = joinFieldId;
						}
					};
				
				isJoinEditorShownRef.current = true;
				joinModalIdRef.current = showModal({
					title: linkDisplayMsg || `Link ${joinModel}`,
					w: 600,
					maxH: 500,
					whichModal: 'windowedEditor',
					stackMode: 'push',
					canClose: true,
					body: <SmartEditor
								parent={self}
								reference="joinEditor"
								model={joinModel}
								Repository={joinRepository}
								selection={[joinRecord]}
								initialRecordId={initialRecordId}
								selectorId={selectorId}
								selectorSelected={selectorSelected}
								selectorSelectedField={selectorSelectedField}
								initialEditorMode={EDITOR_MODE__EDIT}
								editorMode={EDITOR_MODE__EDIT}
								onAdd={setLinkedRecordIdToSelect}
								onEditorClose={closeJoinEditor}
								side={side}
							/>,
					onCancel: closeJoinEditor,
				});
			},
			doAdd = async (e, values) => {
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				if (canUser && !canUser(ADD)) {
					showPermissionsError(ADD);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}


				const selection = getSelection();
				let addValues = values;

				if (Repository?.isLoading) {
					// NOTE: This is a hack to prevent adding a new record while the repository is still loading.
					// This can happen when the repository is still loading, and the user clicks the 'Add' button.
					setTimeout(() => {
						doAdd(e, values);
					}, 500);
					return;
				}

				if (!values) {
					// you can either:
					// 1. directlty submit 'values' to use in doAdd(), or
					// 2. Use the repository's default values (defined on each property as 'defaultValue'), or
					// 3. Individually override the repository's default values with submitted 'defaultValues' (given as a prop to this HOC)
					let defaultValuesToUse = Repository.getSchema().getDefaultValues();
					if (getDefaultValues()) {
						_.merge(defaultValuesToUse, getDefaultValues());
					}
					addValues = {...defaultValuesToUse};
				}

				if (selectorId && !_.isEmpty(selectorSelected)) {
					addValues[selectorId] = selectorSelected[selectorSelectedField];
				}

				if (getNewEntityDisplayValue()) {
					const displayPropertyName = newEntityDisplayProperty || Repository.getSchema().model.displayProperty;
					addValues[displayPropertyName] = getNewEntityDisplayValue();
				}

				if (getListeners().onBeforeAdd) {
					// This listener is set by child components using setWithEditListeners()
					const listenerResult = await getListeners().onBeforeAdd(addValues);
					if (listenerResult === false) {
						return;
					}
					if (listenerResult) {
						// allow the listener to override the addValues by returning an object
						addValues = listenerResult;
					}
				}
				if (onBeforeAdd) {
					// This listener is set by parent components using a prop
					const listenerResult = await onBeforeAdd(addValues);
					if (listenerResult === false) {
						return;
					}
					if (listenerResult) {
						// allow the listener to override the addValues by returning an object
						addValues = listenerResult;
					}
				}

				if (isTree) {
					if (!selection[0]) {
						throw Error('Must select a parent node.');
					}
					const parent = selection[0];
					addValues.parentId = parent.id;
					addValues.depth = parent.depth +1;
				} else {
					// Set repository to sort by id DESC and switch to page 1, so this new entity is guaranteed to show up on the current page, even after saving
					const currentSorter = Repository.sorters[0];
					if (currentSorter.name.match(/__sort_order$/)) { // when it's using a sort column, keep using it
						if (currentSorter.direction !== 'DESC') {
							Repository.pauseEvents();
							Repository.sort(currentSorter.name, 'DESC');
							Repository.setPage(1);
							Repository.resumeEvents();
							await Repository.reload();
						}
					} else if (currentSorter.name !== Repository.schema.model.idProperty || currentSorter.direction !== 'DESC') {
						Repository.pauseEvents();
						Repository.sort(Repository.schema.model.idProperty, 'DESC');
						Repository.setPage(1);
						Repository.resumeEvents();
						await Repository.reload();
					}
				}

				// Unmap the values, so we can input true originalData
				addValues = Repository.unmapData(addValues);


				setIsAdding(true);
				setIsSaving(true);
				let entity = null,
					interceptedDuplicateMessage = '';
				const previousErrorHandler = Repository.errorHandler;
				try {
					if (duplicatesAreDisallowedButCanBeLinked) {
						// duplicate module
						// temporarily override the error handler to catch join duplicate errors
						Repository.setErrorHandler((...args) => {
							const message = extractErrorMessage(...args);
							if (isJoinDuplicateError(message)) {
								interceptedDuplicateMessage = message || 'This link already exists.';
								return;
							}
							if (_.isFunction(previousErrorHandler)) {
								previousErrorHandler(...args);
							} else {
								Repository.emit('error', ...args);
							}
						});
					}
					entity = await Repository.add(addValues, false, true, { // isPersisted=false, isDelayedSave=true
						requestParams: getJoinRequestParams(),
					});
					if (duplicatesAreDisallowedButCanBeLinked && interceptedDuplicateMessage) {
						// duplicate module
						setIsAdding(false);
						showDuplicateRecordAlert(interceptedDuplicateMessage);
						return;
					}
				} catch (err) {
					setIsAdding(false);
					throw err;
				} finally {
					if (duplicatesAreDisallowedButCanBeLinked) {
						// duplicate module
						Repository.setErrorHandler(previousErrorHandler || null); // restore the previous error handler
					}
					setIsSaving(false);
				}
				if (!entity) {
					return;
				}
				setIsIgnoreNextSelectionChange(true);
				setSelection([entity]);
				if (getListeners().onAfterAdd) {
					await getListeners().onAfterAdd(entity);
				}
				if (Repository.isAutoSave) {
					// for isAutoSave Repositories, submit the handers right away
					if (getListeners().onAfterAddSave) {
						await getListeners().onAfterAddSave(selection);
					}
					if (onAdd) {
						await onAdd(entity);
					}
				}
				setIsEditorViewOnly(false);
				setEditorMode(Repository.isAutoSave ? EDITOR_MODE__EDIT : EDITOR_MODE__ADD);
				setIsEditorShown(true);
			},
			doEdit = async () => {
				if (getIsEditorDisabledByParent()) {
					return;
				}
				const inheritedEditorMode = getInheritedEditorMode();
				if (inheritedEditorMode === EDITOR_MODE__VIEW) {
					await doView(false);
					return;
				}
				if (inheritedEditorMode === EDITOR_MODE__EDIT && (!userCanEdit || disableEdit || canEditorViewOnly)) {
					await showViewFallback();
					return;
				}
				if (canUser && !canUser(EDIT)) {
					if (inheritedEditorMode === EDITOR_MODE__EDIT) {
						await showViewFallback();
						return;
					}
					showPermissionsError(EDIT);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				const selection = getSelection();
				if (_.isEmpty(selection) || (_.isArray(selection) && (selection.length > 1 || selection[0]?.isDestroyed))) {
					return;
				}
				if (getListeners().onBeforeEdit) {
					const listenerResult = await getListeners().onBeforeEdit();
					if (listenerResult === false) {
						return;
					}
				}
				setIsEditorViewOnly(false);
				setEditorMode(EDITOR_MODE__EDIT);
				setIsEditorShown(true);
			},
			doDelete = async (args) => {
				// even though this method is called 'doDelete', it still doesn't actually delete anything.
				// onEditorDelete -> doDelete -> deleteRecord
				if (!!crudJoinedRecordDirectly) {
					return doUnlink(args);
				}
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				if (canUser && !canUser(DELETE)) {
					showPermissionsError(DELETE);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				let cb = null;
				if (_.isFunction(args)) {
					cb = args;
				}
				const
					selection = getSelection(),
					isSingle = selection.length === 1,
					hasTreeSelection = isTree || _.some(selection, (selected) => !!selected?.isTree),
					firstSelection = selection[0],
					isTreeNode = firstSelection?.isTree,
					hasChildren = isTreeNode ? (firstSelection?.hasChildren || !!firstSelection?.hasChildrenOfOtherNodeTypes) : false,
					isPhantom = firstSelection?.isPhantom;
				if (
					_.isEmpty(selection) ||
					(_.isArray(selection) && (
						selection[0]?.isDestroyed ||
						(selection.length > 1 && !enableMultiDelete)
					))
				) {
					return;
				}
				if (_.isArray(selection) && selection.length > 1 && hasTreeSelection) {
					alert('Cannot bulk delete tree nodes.');
					return;
				}

				if (isSingle && isTreeNode && hasChildren) {
					alert({
						title: 'How to Handle children?',
						message: 'The node you have selected for deletion has children. ' + 
								'Should these children be moved up to this node\'s parent, or be deleted?',
						buttons: [
							<Button
								key="moveBtn"
								colorScheme="danger"
								onPress={() => doMoveChildren(cb)}
								text="Move Children"
								className="mr-2"
							/>,
							<Button
								key="deleteBtn"
								colorScheme="danger"
								onPress={() => doDeleteChildren(cb)}
								text="Delete Children"
							/>
						],
						includeCancel: true,
						suppressOnOk: true,
						w: 470,
					});
				} else if (isSingle && isPhantom) {
					deleteRecord(cb);
				} else {
					const identifier = getRecordIdentifier(selection);
					confirm('Are you sure you want to delete the ' + identifier, () => deleteRecord(null, cb));
				}
			},
			doMoveChildren = (cb) => {
				hideAlert();
				deleteRecord(true, cb);
			},
			doDeleteChildren = (cb) => {
				hideAlert();
				deleteRecord(false, cb);
			},
			deleteRecord = async (moveSubtreeUp, cb) => {
				if (canUser && !canUser(DELETE)) {
					showPermissionsError(DELETE);
					return;
				}
				const selection = getSelection();
				if (onBeforeDelete) {
					// This listener is set by parent components using a prop
					const listenerResult = await onBeforeDelete(selection);
					if (listenerResult === false) {
						return;
					}
				}
				if (getListeners().onBeforeDelete) {
					// This listener is set by child components using setWithEditListeners()
					const listenerResult = await getListeners().onBeforeDelete(selection);
					if (listenerResult === false) {
						return;
					}
				}


				await Repository.delete(selection, moveSubtreeUp);
				if (!Repository.isAutoSave) {
					await Repository.save();
				}


				if (getListeners().onAfterDelete) {
					await getListeners().onAfterDelete(selection);
				}
				setSelection([]);
				if (editorType === EDITOR_TYPE__SIDE) {
					// Allow the side editor to close when an added record is deleted.
					setIsAdding(false);
				}
				if (cb) {
					cb(selection);
				}
				if (onChange) {
					onChange(selection);
				}
				if (onDelete) {
					onDelete(selection);
				}
			},
			doUnlink = async (args) => {
				// even though this method is called 'doUnlink', it still doesn't actually delete anything.
				// onEditorUnlink -> doUnlink -> unlinkRecord
			
				// Unlink flow in joined-direct mode:
				// resolve AB rows for selected children, delete AB rows, then reload B grid.
				if (!crudJoinedRecordDirectly) {
					return;
				}
				if (!joinModel) {
					throw Error('joinModel is required when crudJoinedRecordDirectly=true.');
				}
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				const joinPermissionsModel = getJoinPermissionsModel();
				if (canUser && !canUser(DELETE, joinPermissionsModel)) {
					showPermissionsError(DELETE, joinPermissionsModel);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				let cb = null;
				if (_.isFunction(args)) {
					cb = args;
				}
				const
					selection = getSelection(),
					isSingle = selection.length === 1,
					hasTreeSelection = isTree || _.some(selection, (selected) => !!selected?.isTree),
					firstSelection = selection[0],
					isTreeNode = firstSelection?.isTree,
					hasChildren = isTreeNode ? (firstSelection?.hasChildren || !!firstSelection?.hasChildrenOfOtherNodeTypes) : false,
					isPhantom = firstSelection?.isPhantom;
				if (
					_.isEmpty(selection) ||
					(_.isArray(selection) && (
						selection[0]?.isDestroyed ||
						(selection.length > 1 && !enableMultiDelete)
					))
				) {
					return;
				}
				if (_.isArray(selection) && selection.length > 1 && hasTreeSelection) {
					alert('Cannot bulk unlink tree nodes.');
					return;
				}

				if (isSingle && isTreeNode && hasChildren) {
					alert({
						title: 'How to Handle children?',
						message: 'The node you have selected for unlinking has children. ' + 
								'Should these children be moved up to this node\'s parent, or be deleted?',
						buttons: [
							<Button
								key="moveBtn"
								colorScheme="danger"
								onPress={() => doMoveChildrenForUnlink(cb)}
								text="Move Children"
								className="mr-2"
							/>,
							<Button
								key="deleteBtn"
								colorScheme="danger"
								onPress={() => doUnlinkChildren(cb)}
								text="Delete Children"
							/>
						],
						includeCancel: true,
						suppressOnOk: true,
						w: 470,
					});
				} else if (isSingle && isPhantom) {
					unlinkRecord(cb);
				} else {
					const identifier = getRecordIdentifier(selection);
					confirm('Are you sure you want to unlink the ' + identifier, () => unlinkRecord(null, cb));
				}
			},
			doMoveChildrenForUnlink = (cb) => {
				hideAlert();
				unlinkRecord(true, cb);
			},
			doUnlinkChildren = (cb) => {
				hideAlert();
				unlinkRecord(false, cb);
			},
			unlinkRecord = async (moveSubtreeUp, cb) => {
				if (canUser && !canUser(DELETE)) {
					showPermissionsError(DELETE);
					return;
				}
				const selection = getSelection();
				if (onBeforeUnlink) {
					// This listener is set by parent components using a prop
					const listenerResult = await onBeforeUnlink(selection);
					if (listenerResult === false) {
						return;
					}
				}
				if (getListeners().onBeforeUnlink) {
					// This listener is set by child components using setWithEditListeners()
					const listenerResult = await getListeners().onBeforeUnlink(selection);
					if (listenerResult === false) {
						return;
					}
				}
				if (moveSubtreeUp) {
					throw new Error('unlinkRecord with moveSubtreeUp is not implemented.'); // TODO: implement this!
				}


				const {
						joinRepository,
						parentJoinField,
						childJoinField,
					} = await getJoinFields(),
					parentId = getParentRecordId(),
					resolvedJoinRecords = [];
				for (const selectedRecord of selection) {
					// Resolve each selected B to its AB join row for this current parent A.
					const childId = selectedRecord?.id;
					if (!childId) {
						continue;
					}
					const
						params = {
							['conditions[' + parentJoinField + ']']: parentId,
							['conditions[' + childJoinField + ']']: childId,
						},
						joinRecords = await joinRepository.getMultipleEntitiesFromServerByParams(params),
						joinRecord = joinRecords[0] ?? null; // NOTE: Using the first record assumes there is only one valid AB join record. There could be many!

					if (joinRecord) {
						resolvedJoinRecords.push(joinRecord);
					}
				}
				await joinRepository.delete(resolvedJoinRecords, moveSubtreeUp);
				if (!joinRepository.isAutoSave) {
					await joinRepository.save();
				}


				if (getListeners().onAfterUnlink) {
					await getListeners().onAfterUnlink(selection);
				}
				setSelection([]);
				if (cb) {
					cb(selection);
				}
				if (onChange) {
					onChange(selection);
				}
				if (onUnlink) {
					onUnlink(selection);
				}

				
				oneHatData.deleteRepository(joinRepository.id); // prevent memory leaks of unique joinRepository
				await Repository.reload();
			},
			doView = async (allowEditing = false) => {
				if (getIsEditorDisabledByParent()) {
					return;
				}
				const inheritedEditorMode = getInheritedEditorMode();
				if (inheritedEditorMode === EDITOR_MODE__EDIT) {
					await doEdit();
					return;
				}
				if (inheritedEditorMode === EDITOR_MODE__VIEW) {
					allowEditing = false;
				}
				if (!userCanView) {
					return;
				}
				if (canUser && !canUser(VIEW)) {
					showPermissionsError(VIEW);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}
				if (editorType === EDITOR_TYPE__INLINE) {
					alert('Cannot view in inline editor.');
					return; // inline editor doesn't have a view mode
				}

				// check permissions for view

				const selection = getSelection();
				if (selection.length !== 1) {
					return;
				}
				setIsEditorViewOnly(!allowEditing);
				setEditorMode(EDITOR_MODE__VIEW);
				setIsEditorShown(true);

				if (getListeners().onAfterView) {
					await getListeners().onAfterView();
				}
			},
			doDuplicate = async () => {
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				if (!userCanEdit || disableDuplicate) {
					return;
				}
				if (canUser && !canUser(DUPLICATE)) {
					showPermissionsError(DUPLICATE);
					return;
				}
				if (canProceedWithCrud && !canProceedWithCrud()) {
					return;
				}

				const selection = getSelection();
				if (selection.length !== 1) {
					return;
				}

				if (useRemoteDuplicate) {
					return await onRemoteDuplicate();
				}

				let isSuccess = false,
					duplicateEntity;
				try {
					const
						entity = selection[0],
						idProperty = Repository.getSchema().model.idProperty,
						rawValues = getDuplicateValues ? getDuplicateValues(entity) : _.omit(entity.getOriginalData(), idProperty);
					rawValues.id = null; // unset the id of the duplicate

					setIsWaitModalShown(true);

					duplicateEntity = await Repository.add(rawValues, false, true); // isPersisted=false, isDelayedSave=true
					isSuccess = true;

				} catch(err) {
					// do nothing
				} finally {
					setIsWaitModalShown(false);
				}

				if (isSuccess) {
					setIsIgnoreNextSelectionChange(true);
					setSelection([duplicateEntity]);
					setEditorMode(EDITOR_MODE__EDIT);
					setIsEditorShown(true);
				}
			},
			onRemoteDuplicate = async () => {
				let isSuccess = false,
					duplicateEntity;
				try {
					const
						selection = getSelection(),
						entity = selection[0];
					
					setIsWaitModalShown(true);

					duplicateEntity = await Repository.remoteDuplicate(entity);
					isSuccess = true;
					
				} catch(err) {
					// do nothing
				} finally {
					setIsWaitModalShown(false);
				}
				if (isSuccess && duplicateEntity) {
					setIsIgnoreNextSelectionChange(true);
					setSelection([duplicateEntity]);
					doEdit();
					return duplicateEntity;
				}
			},
			doEditorSave = async (data, e, options = {}) => {
				const
					shouldAddAgain = !!options?.useAddAndNew,
					shouldCloseAfterAdd = !!options?.useAddAndClose;
				if (getIsEditorDisabledByParent()) {
					return false;
				}
				let mode = getEditorMode() === EDITOR_MODE__ADD ? ADD : EDIT;
				if (canUser && !canUser(mode)) {
					showPermissionsError(mode);
					return;
				}

				// NOTE: The Form submits onSave for both adds (when not isAutoSave) and edits.
				const
					selection = getSelection(),
					isSingle = selection.length === 1;
				let useStaged = false;
				if (isSingle) {
					// just update this one entity
					selection[0].setValues(data);

					// In ADD mode, if record is phantom and nothing is dirty, stage it so save() still submits and solidifies.
					if (getEditorMode() === EDITOR_MODE__ADD && selection[0].isPhantom && !selection[0].isDirty) {
						selection[0].markStaged();
						useStaged = true;
					}

				} else if (selection.length > 1) {
					// Edit multiple entities

					// Loop through all entities and change fields that are not null
					const propertyNames = Object.getOwnPropertyNames(data);
					_.each(propertyNames, (propertyName) => {
						if (!_.isNil(data[propertyName])) {
							_.each(selection, (rec) => {
								rec[propertyName] = data[propertyName]
							});
						}
					});
				}

				if (getListeners().onBeforeSave) {
					const listenerResult = await getListeners().onBeforeSave(selection);
					if (listenerResult === false) {
						return;
					}
				}

				setIsSaving(true);
				if (waitWhileSaving) {
					setIsWaitModalShown(true);
				}
				let hasSaveError = false,
					interceptedDuplicateMessage = '';
				const previousErrorHandler = Repository.errorHandler;

				try {
					if (duplicatesAreDisallowedButCanBeLinked) {
						// duplicate module
						// temporarily override the error handler to catch join duplicate errors
						Repository.setErrorHandler((...args) => {
							const message = extractErrorMessage(...args);
							if (isJoinDuplicateError(message)) {
								interceptedDuplicateMessage = message || 'This link already exists.';
								return;
							}
							hasSaveError = true;
							if (_.isFunction(previousErrorHandler)) {
								previousErrorHandler(...args);
							} else {
								Repository.emit('error', ...args);
							}
						});
					}
					await Repository.save(null, useStaged, {
						requestParams: getEditorMode() === EDITOR_MODE__ADD ? getJoinRequestParams() : null,
					});
				} finally {
					if (duplicatesAreDisallowedButCanBeLinked) {
						Repository.setErrorHandler(previousErrorHandler || null);
					}
					setIsSaving(false);
					if (waitWhileSaving) {
						setIsWaitModalShown(false);
					}
				}

				if (interceptedDuplicateMessage) {
					showDuplicateRecordAlert(interceptedDuplicateMessage);
					return false;
				}

				if (!hasSaveError) {
					if (onChange) {
						onChange(selection);
					}
					if (getEditorMode() === EDITOR_MODE__ADD) {
						if (onAdd) {
							await onAdd(selection);
						}
						if (getListeners().onAfterAddSave) {
							await getListeners().onAfterAddSave(selection);
						}
						setIsAdding(false);

						if (shouldAddAgain) {
							if (showInfo) {
								showInfo('New record created successfully. You can add another one now.');
							}
							await doAdd(e);
						} else if (shouldCloseAfterAdd) {
							setIsEditorShown(false);
						} else {
							if (!canUser || canUser(EDIT)) {
								setEditorMode(EDITOR_MODE__EDIT);
							} else {
								setEditorMode(EDITOR_MODE__VIEW);
							}
						}
					} else if (getEditorMode() === EDITOR_MODE__EDIT) {
						if (getListeners().onAfterEdit) {
							await getListeners().onAfterEdit(selection);
						}
						if (onSave) {
							onSave(selection);
						}
					}
					if (editorType === EDITOR_TYPE__INLINE) {
						setIsEditorShown(false);
					}
				}

				return !hasSaveError;
			},
			doEditorCancel = (options = {}) => {
				const shouldForceClose = !!options.force;
				async function doIt() {
					const
						selection = getSelection(),
						isSingle = selection.length === 1,
						isPhantom = selection[0] && !selection[0]?.isDestroyed && selection[0].isPhantom;
					if (isSingle && isPhantom) {
						await deleteRecord();
					}
					
					// Prevent stale ADD mode from leaking to the next selection after a cancel.
					if (!canEditorViewOnly && userCanEdit && !disableEdit && (!canUser || canUser(EDIT))) {
						setEditorMode(EDITOR_MODE__EDIT);
					} else {
						setEditorMode(EDITOR_MODE__VIEW);
					}

					setIsAdding(false);
					setIsEditorShown(false);
				}
				if (shouldForceClose) {
					setIsAdding(false);
					setIsEditorShown(false);
					return true;
				}
				const formState = editorStateRef.current;
				if (!formState) {
					if (!canEditorViewOnly && userCanEdit && !disableEdit && (!canUser || canUser(EDIT))) {
						setEditorMode(EDITOR_MODE__EDIT);
					} else {
						setEditorMode(EDITOR_MODE__VIEW);
					}
					setIsAdding(false);
					setIsEditorShown(false);
					// Close is allowed immediately when nothing is dirty.
					return true;
				}
				if (!_.isEmpty(formState.dirtyFields)) {
					// Important modal contract: return false so withModal keeps the editor
					// open while this confirm dialog is shown on top.
					confirm('This record has unsaved changes. Are you sure you want to cancel editing? Changes will be lost.', doIt);
					return false;
				} else {
					doIt();
					// No unsaved changes, allow modal close now.
					return true;
				}
			},
			doEditorClose = (options = {}) => {
				if (isAdding) {
					// Bubble boolean close intent from doEditorCancel up to withModal.
					return doEditorCancel(options);
				}
				setIsEditorShown(false);
				// Default close path when not in add flow.
				return true;
			},
			doEditorDelete = async () => {
				if (!!crudJoinedRecordDirectly) {
					return doEditorUnlink();
				}
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				if (canUser && !canUser(DELETE)) {
					showPermissionsError(DELETE);
					return;
				}

				await doDelete(() => {
					setEditorMode(EDITOR_MODE__VIEW);
					setIsEditorShown(false);
				});
			},
			doEditorLink = async () => {
				return doLink();
			},
			doEditorUnlink = async () => {
				if (getIsEditorDisabledByParent()) {
					return;
				}
				if (getInheritedEditorMode() === EDITOR_MODE__VIEW) {
					return;
				}
				if (canUser && !canUser(DELETE)) {
					showPermissionsError(DELETE);
					return;
				}

				await doUnlink(() => {
					setEditorMode(EDITOR_MODE__VIEW);
					setIsEditorShown(false);
				});
			},
			calculateEditorMode = () => {
				// Calculate the editor's effective mode based on parent inheritance, permissions, and local selection state.
				// Priority order:
				// 1. If parent is save-locked (unsaved ancestor), force VIEW mode
				// 2. If parent forces VIEW mode via inheritance, return VIEW (child cannot edit if parent is view-only)
				// 3. If parent forces EDIT mode via inheritance, check child permissions:
				//    a. If parent disabled, child disabled, or child cannot edit, return VIEW
				//    b. If single phantom record, return ADD (new record being created)
				//    c. Otherwise return EDIT or VIEW based on selection count
				// 4. Fall back to local selection heuristics (multiple→EDIT, single→VIEW, stays in previous mode if configured)
				const
					selection = getSelection(),
					inheritedEditorMode = getInheritedEditorMode();

				if (getIsEditorDisabledByParent()) {
					return EDITOR_MODE__VIEW;
				}

				if (inheritedEditorMode === EDITOR_MODE__VIEW) {
					return EDITOR_MODE__VIEW;
				}

				if (inheritedEditorMode === EDITOR_MODE__EDIT) {
					if (!getCanEditorBeInEditMode()) {
						return EDITOR_MODE__VIEW;
					}
					if (canEditorViewOnly || !userCanEdit || disableEdit) {
						return EDITOR_MODE__VIEW;
					}
					if (canUser && !canUser(EDIT)) {
						return EDITOR_MODE__VIEW;
					}
					if (canRecordBeEdited && canRecordBeEdited(selection) === false) {
						return EDITOR_MODE__VIEW;
					}
					if (selection.length === 1 && !selection[0].isDestroyed && selection[0].isPhantom && !disableAdd) {
						return EDITOR_MODE__ADD;
					}
					return selection.length ? EDITOR_MODE__EDIT : EDITOR_MODE__VIEW;
				}

				if (!getCanEditorBeInEditMode()) { // this is a result of canRecordBeEdited returning false
					return EDITOR_MODE__VIEW;
				}

				let isIgnoreNextSelectionChange = getIsIgnoreNextSelectionChange(),
					doStayInEditModeOnSelectionChange = stayInEditModeOnSelectionChange;
				if (!_.isNil(UiGlobals.stayInEditModeOnSelectionChange) && !ignoreGlobalStayInEditModeOnSelectionChange) {
					// allow global override for this property
					doStayInEditModeOnSelectionChange = UiGlobals.stayInEditModeOnSelectionChange;
				}
				if (doStayInEditModeOnSelectionChange) {
					isIgnoreNextSelectionChange = true;
				}

				const canUseEditMode = () => {
					// Determines if the editor can be used in edit mode based on various conditions.
					return (
						getCanEditorBeInEditMode() &&
						!canEditorViewOnly &&
						userCanEdit &&
						!disableEdit &&
						(!canUser || canUser(EDIT)) &&
						(!canRecordBeEdited || canRecordBeEdited(selection) !== false)
					);
				};

				// navigation intents may want to open the editor in EDIT mode for a new selection.
				const shouldOpenNavigationSelectionInEditMode = navigationEditorModeRef.current?.mode === EDITOR_MODE__EDIT && selection.length === 1 && String(selection[0].id) === String(navigationEditorModeRef.current.id);
				if (navigationEditorModeRef.current && selection.length && !shouldOpenNavigationSelectionInEditMode) {
					navigationEditorModeRef.current = null;
				}

				// calculateEditorMode gets called only on selection changes
				let mode;
				if (shouldOpenNavigationSelectionInEditMode) {
					// A navigation-selected record explicitly overrides the usual
					// single-selection default of view mode.
					mode = EDITOR_MODE__EDIT;
				} else if (editorType === EDITOR_TYPE__SIDE && !_.isNil(UiGlobals.isSideEditorAlwaysEditMode) && UiGlobals.isSideEditorAlwaysEditMode) {
					// special case: side editor is always edit mode
					mode = EDITOR_MODE__EDIT;
				} else {
					if (isIgnoreNextSelectionChange) {
						mode = getEditorMode();
						if (!canEditorViewOnly && userCanEdit) {
							if (selection.length > 1) {
								if (!disableEdit) {
									// For multiple entities selected, change it to edit multiple mode
									mode = EDITOR_MODE__EDIT;
								}
							} else if (selection.length === 1 && !selection[0].isDestroyed && selection[0].isPhantom) {
								if (!disableAdd) {
									// When a phantom entity is selected, change it to add mode.
									mode = EDITOR_MODE__ADD;
								}
							}
						}
					} else {
						mode = selection.length > 1 ? EDITOR_MODE__EDIT : EDITOR_MODE__VIEW;
					}
				}
				if (mode === EDITOR_MODE__EDIT && !canUseEditMode()) {
					return EDITOR_MODE__VIEW;
				}

				return mode;
			},
			setEditMode = () => {
				if (getIsEditorDisabledByParent() || getIsEditorModeControlledByParent()) {
					return;
				}
				if (canUser && !canUser(EDIT)) {
					showPermissionsError(EDIT);
					return;
				}

				setEditorMode(EDITOR_MODE__EDIT);
			},
			setViewMode = () => {
				if (getIsEditorDisabledByParent() || getIsEditorModeControlledByParent()) {
					return;
				}
				if (canUser && !canUser(VIEW)) {
					showPermissionsError(VIEW);
					return;
				}

				function doIt() {
					setEditorMode(EDITOR_MODE__VIEW);
				}
				const formState = editorStateRef.current;
				if (!_.isEmpty(formState.dirtyFields)) {
					confirm('This record has unsaved changes. Are you sure you want to switch to "View" mode? Changes will be lost.', doIt);
				} else {
					doIt();
				}
			};

		const
			inheritedEditorMode = getInheritedEditorMode(),
			isEditorDisabledByParent = getIsEditorDisabledByParent(),
			isEditorModeControlledByParent = getIsEditorModeControlledByParent(),
			isCurrentSelectionUnsaved = getIsCurrentSelectionUnsaved(),
			isAnyAncestorUnsaved = getIsParentSaveLocked() || isCurrentSelectionUnsaved,
			isCrudBlockedByInheritedView = inheritedEditorMode === EDITOR_MODE__VIEW,
			joinPermissionsModel = getJoinPermissionsModel(),
			canUseJoinAdd = !crudJoinedRecordDirectly || (!!joinModel && (!canUser || canUser(ADD, joinPermissionsModel))),
			canUseJoinDelete = !crudJoinedRecordDirectly || (!!joinModel && (!canUser || canUser(DELETE, joinPermissionsModel)));

		useEffect(() => {
			const shouldIgnoreTransientEmptySelection = !selection?.length && !!lastSelection?.length && (isSaving || isAdding);

			if (editorType === EDITOR_TYPE__SIDE) {
				const
					isBusy = isSaving || isAdding,
					shouldKeepEditorOpen = isBusy && !selection?.length && !!lastSelection?.length && getIsEditorShown();
				if (!isBusy) {
					if (isEditorDisabledByParent) {
						setIsEditorShown(false);
					} else if (selection?.length || shouldKeepEditorOpen) { // keep the side editor open during transient empty-selection churn while a save/reload is in flight
						setIsEditorShown(true);
					} else {
						// no selection, so close the editor
						setIsEditorShown(false);
					}
				}
			}

			if (canRecordBeEdited && canRecordBeEdited(selection) === false) {
				setCanEditorBeInEditMode(false);
			} else {
				setCanEditorBeInEditMode(true);
			}

			if (isEditorDisabledByParent || inheritedEditorMode === EDITOR_MODE__VIEW) {
				setIsEditorViewOnly(true);
			} else if (inheritedEditorMode === EDITOR_MODE__EDIT) {
				const canEditInInheritedMode =
					!canEditorViewOnly &&
					userCanEdit &&
					!disableEdit &&
					(!canUser || canUser(EDIT)) &&
					(!canRecordBeEdited || canRecordBeEdited(selection));
				setIsEditorViewOnly(!canEditInInheritedMode);
			}

			if (shouldIgnoreTransientEmptySelection || isSameSelectionIdentity(lastSelection, selection)) {
				setIsIgnoreNextSelectionChange(true);
			}

			setEditorMode(calculateEditorMode());
			if (!shouldIgnoreTransientEmptySelection) {
				setLastSelection(selection);
			}
			
			// Push isIgnoreNextSelectionChange until after a microtask to ensure all
			// synchronous operations (including listener callbacks) are complete
			// (this is to prevent the editor from immediately switching modes on doAdd in Tree)
			Promise.resolve().then(() => {
				setIsIgnoreNextSelectionChange(false);
			});
		}, [selection, inheritedEditorMode, isEditorDisabledByParent, isSaving, isAdding]);

		if (self) {
			self.add = doAdd;
			self.edit = doEdit;
			self.delete = doDelete;
			self.link = doLink;
			self.unlink = doUnlink;
			self.moveChildren = doMoveChildren;
			self.deleteChildren = doDeleteChildren;
			self.duplicate = doDuplicate;
			self.setIsEditorShown = setIsEditorShown;
		}
		setNewEntityDisplayValue(newEntityDisplayValue);
		setDefaultValues(defaultValues);

		const shouldIgnoreTransientEmptySelection = !selection?.length && !!lastSelection?.length && (isSaving || isAdding);
		if (!shouldIgnoreTransientEmptySelection && !isSameSelectionIdentity(lastSelection, selection)) {
			// NOTE: If I don't calculate this on the fly for selection changes,
			// we see a flash of the previous state, since useEffect hasn't yet run.
			// (basically redo what's in the useEffect, above)
			setEditorMode(calculateEditorMode());
		}

		const editorModeContextValue = {
			effectiveEditorMode: getEditorMode(),
			isAnyAncestorUnsaved,
		};

		return <EditorModeContext.Provider value={editorModeContextValue}>
				<WrappedComponent
					{...withInjectedHocProps(incomingProps, {
						currentRecord,
						setCurrentRecord,
						isEditorShown: getIsEditorShown(),
						getIsEditorShown,
						isEditorViewOnly,
						isEditorModeControlledByParent,
						isEditorDisabledByParent,
						isAdding,
						isSaving,
						editorMode: getEditorMode(),
						getEditorMode,
						onEditMode: (isEditorModeControlledByParent || isEditorDisabledByParent) ? null : setEditMode,
						onViewMode: (isEditorModeControlledByParent || isEditorDisabledByParent) ? null : setViewMode,
						editorStateRef,
						setIsEditorShown,
						setIsIgnoreNextSelectionChange,
						onAdd: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !userCanEdit || disableAdd) ? null : doAdd,
						onEdit: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !userCanEdit || disableEdit || (canRecordBeEdited && !canRecordBeEdited(selection))) ? null : doEdit,
						onDelete: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !userCanEdit || disableDelete || (canRecordBeDeleted && !canRecordBeDeleted(selection))) ? null : doDelete,
						onLink: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !crudJoinedRecordDirectly || disableAdd || !canUseJoinAdd) ? null : doLink,
						onUnlink: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !crudJoinedRecordDirectly || !canUseJoinDelete) ? null : doUnlink,
						onView: isEditorDisabledByParent ? null : doView,
						onDuplicate: (isEditorDisabledByParent || isCrudBlockedByInheritedView) ? null : doDuplicate,
						onEditorSave: doEditorSave,
						onEditorCancel: doEditorCancel,
						onEditorDelete: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !userCanEdit || disableDelete) ? null : doEditorDelete,
						onEditorLink: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !crudJoinedRecordDirectly || disableAdd || !canUseJoinAdd) ? null : doEditorLink,
						onEditorUnlink: (isEditorDisabledByParent || isCrudBlockedByInheritedView || !crudJoinedRecordDirectly || !canUseJoinDelete) ? null : doEditorUnlink,
						onEditorClose: doEditorClose,
						setWithEditListeners: setListeners,
						isEditor: true,
						ancillaryEventHandlers: {
							onAdd,
							onChange,
							onDelete,
							onSave,
						},
						userCanEdit,
						userCanView,
						enableMultiDelete,
						disableAdd: disableAdd || isEditorDisabledByParent || isCrudBlockedByInheritedView,
						disableEdit: disableEdit || isEditorDisabledByParent || isCrudBlockedByInheritedView,
						disableDelete: disableDelete || isEditorDisabledByParent || isCrudBlockedByInheritedView,
						disableDuplicate: disableDuplicate || isEditorDisabledByParent || isCrudBlockedByInheritedView,
						disableView: disableView || isEditorDisabledByParent,
						crudJoinedRecordDirectly,
						linkDisplayMsg,
						unlinkDisplayMsg,
						joinModel,
						joinPermissionsModel,
						setSelection: setSelectionDecorated,
						isTree,
					})}
					ref={ref}
				/>
			</EditorModeContext.Provider>;
	});

	ComponentWithEditor[WITH_EDITOR_MARKER] = true;
	return ComponentWithEditor;
}