import { useState, useEffect, useRef, useMemo, useCallback, createRef, forwardRef, } from 'react';
import {
	Box,
	FlatList,
	HStack,
	Pressable,
	// ScrollView,
	Text,
	VStack,
	VStackNative,
} from '@onehat-gluestack';
import clsx from 'clsx';
import {
	ScrollView,
} from 'react-native';
import {
	SELECTION_MODE_SINGLE,
	SELECTION_MODE_MULTI,
} from '../../Constants/Selection.js';
import {
	EDITOR_TYPE__SIDE,
	EDITOR_TYPE__INLINE,
	EDITOR_TYPE__PLAIN,
} from '../../Constants/Editor.js';
import {
	EDIT,
	VIEW,
} from '../../Constants/Commands.js';
import {
	DROP_POSITION_BEFORE,
	DROP_POSITION_AFTER,
} from '../../Constants/Grid.js';
import {
	LOAD_CAUSES__UNKNOWN,
	LOAD_CAUSES__FILTERS_CHANGED,
	LOAD_CAUSES__SORTERS_CHANGED,
	LOAD_CAUSES__EMPTY_STATE_REFRESH,
} from '../../Constants/LoadCauses.js';
import {
	UI_MODE_WEB,
	UI_MODE_NATIVE,
	CURRENT_MODE,
} from '../../Constants/UiModes.js';
import {
	hasHeight,
	hasWidth,
	hasFlex,
} from '../../Functions/tailwindFunctions.js';
import * as yup from 'yup'; // https://github.com/jquense/yup#string
import UiGlobals from '../../UiGlobals.js';
import useForceUpdate from '../../Hooks/useForceUpdate.js';
import withContextMenu from '../Hoc/withContextMenu.js';
import withAlert from '../Hoc/withAlert.js';
import withComponent from '../Hoc/withComponent.js';
import withData from '../Hoc/withData.js';
import { withDropTarget } from '../Hoc/withDnd.js';
import withEvents from '../Hoc/withEvents.js';
import withFilters from '../Hoc/withFilters.js';
import withInlineEditor from '../Hoc/withInlineEditor.js';
import withPermissions from '../Hoc/withPermissions.js';
import withPresetButtons from '../Hoc/withPresetButtons.js';
import withMultiSelection from '../Hoc/withMultiSelection.js';
import withSelection from '../Hoc/withSelection.js';
import withSideEditor from '../Hoc/withSideEditor.js';
import withWindowedEditor from '../Hoc/withWindowedEditor.js';
import Form from '../Form/Form.js';
import getSaved from '../../Functions/getSaved.js';
import setSaved from '../../Functions/setSaved.js';
import getIconButtonFromConfig from '../../Functions/getIconButtonFromConfig.js';
import testProps from '../../Functions/testProps.js';
import gsToHex from '../../Functions/gsToHex.js';
import Loading from '../Messages/Loading.js';
import isSerializable from '../../Functions/isSerializable.js';
import inArray from '../../Functions/inArray.js';
import getComponentFromType from '../../Functions/getComponentFromType.js';
import ReloadButton from '../Buttons/ReloadButton.js';
import CheckboxButton from '../Buttons/CheckboxButton.js';
import GridHeaderRow from './GridHeaderRow.js';
import GridRow, { DragSourceDropTargetGridRow, DragSourceGridRow, DropTargetGridRow } from './GridRow.js';
import Button from '../Buttons/Button.js';
import ExpandButton from '../Buttons/ExpandButton.js';
import IconButton from '../Buttons/IconButton.js';
import PaginationToolbar from '../Toolbar/PaginationToolbar.js';
import NoRecordsFound from './NoRecordsFound.js';
import Toolbar from '../Toolbar/Toolbar.js';
import NoReorderRows from '../Icons/NoReorderRows.js';
import ReorderRows from '../Icons/ReorderRows.js';
import Unauthorized from '../Messages/Unauthorized.js';
import Mask from '../Panel/Mask.js';
import _ from 'lodash';


// This fn gets called many times per component
// First call
// !isInited
// render a placeholder, to get container dimensions
// onInitialLayout()
// set initial pageSize
// setIsInited(true)
// Second call
// !isReady
// set selectorSelected
// load Repo
// Third call
// isReady
// render Grid,
// subsequent calls due to changes of selectorSelected
// re-apply selectorSelected
// subsequent calls due to changes changes in onLayout
// adjust pageSize if needed

// TODO: account for various environments (mainly for optimization):
// RN vs web
// Repository vs data

const
	SINGLE_CLICK = 1,
	DOUBLE_CLICK = 2,
	TRIPLE_CLICK = 3,
	PHASES__INITIAL = 'initial',
	PHASES__MEASURING = 'measuring',
	PHASES__OPTIMIZED = 'optimized',
	DEBUG = false;

function GridComponent(props) {
	const {

			columnsConfig = [], // json configurations for each column
			columnProps = {},
			defaultHiddenColumns = [],
			getRowProps = (item) => {
				let className = clsx(
					'border-bottom-1',
					'border-bottom-grey-500',
				);
				if (CURRENT_MODE === UI_MODE_NATIVE) {
					className += ' py-4';
				}
				return {
					className,
				};
			},
			flatListProps = {},
			onRowPress,
			onRender,
			onGridLoad,
			onLayout,
			disableLoadOnRender = false,
			forceLoadOnRender = false,
			pullToRefresh = true,
			hideNavColumn = true,
			noneFoundText,
			autoAdjustPageSizeToHeight = true,
			showRowExpander = false,
			getExpandedRowContent,
			showHeaders = true,
			showHovers = true,
			showSelectHandle = true,
			getIsRowSelectable,
			getCanSelectItem,
			isRowTextSelectable, // if false, user can't select text in rows (e.g. to copy/paste)
			isRowSelectable = true,
			isRowHoverable = true,
			isDisabled = false,
			canColumnsSort = true,
			canColumnsReorder = true,
			canColumnsResize = true,
			areCellsScrollable = true,
			allowToggleSelection = false, // i.e. single click with no shift key toggles the selection of the item clicked on
			disableBottomToolbar = false,
			disablePagination = false,
			disableSavedColumnsConfig = false,
			bottomToolbar = 'pagination',
			_paginationToolbarProps = {},
			topToolbar = null,
			additionalToolbarButtons = [],
			bg = '#fff',
			canRecordBeEdited,
			alternateRowBackgrounds = true,
			alternatingInterval = 2,
			defaultRowHeight = 48,
			getRowTestId,
			
			// The selectorSelected mechanism allows us to filter results of the primary model, (e.g. WorkOrders)
			//   by the selection on the secondary model (e.g. Equipment). It's used on Grids, Trees, Forms, etc.
			// The 'selectorId' is the name of the primary model's filter (e.g. 'WorkOrders.equipment_id').
			//   which gets submitted to the server as a condition (e.g. 'conditions[WorkOrders.equipment_id]').
			// The 'selectorSelected' is the Entity on the secondary model which is selected (e.g. Equipment).
			// The 'selectorSelectedField' is the field on the secondary model to use as the value for the filter
			//   (e.g. 'fleet_id'). If not given, it defaults to 'id'.
			// It can be disabled altogether for a specific grid ('disableSelectorSelected'), and configured
			//   so that no selection means no results ('noSelectorMeansNoResults').

			selectorId,
			selectorSelected,
			selectorSelectedField = 'id',
			noSelectorMeansNoResults = false,
			disableSelectorSelected = false,
			navigationIntent,
			onNavigationIntentHandled,

			// DND
			canRowsReorder = false,
			canRowDrag, // optional fn to customize whether each row can be dragged
			canRowAcceptDrop, // optional fn to customize whether each node can accept a dropped item: (targetItem, draggedItem) => boolean
			dragProxyField,
			getCustomDragProxy = (item, selection) => { // optional fn to render custom drag preview: (item, selection) => ReactElement
				let selectionCount = selection?.length || 1,
					displayText = dragProxyField ? item[dragProxyField] : (item.displayValue || 'Selected Row');
				return <VStack className="bg-white border border-gray-300 rounded-lg p-3 shadow-lg max-w-[200px]">
							<Text className="font-semibold text-gray-800">{displayText}</Text>
							{selectionCount > 1 && 
								<Text className="text-sm text-gray-600">(+{selectionCount -1} more item{selectionCount > 2 ? 's' : ''})</Text>
							}
						</VStack>;
			},
			customDragPermission,
			dragPreviewOptions, // optional object for drag preview positioning options
			areRowsDragSource = false,
			areRowsDragFromHandleOnly,
			rowDragSourceType,
			getRowDragSourceItem,
			areRowsDropTarget = false,
			dropTargetAccept,
			onRowDrop,
			onDragStart,
			onDragEnd,
			rowLongPressDelayMs,

			// withComponent
			self,

			// withModal
			showModal,
			hideModal,

			// withEditor
			onAdd,
			onEdit,
			onDelete,
			onView,
			onContextMenu,
			isAdding,
			isEditorViewOnly,
			getIsEditorShown,
			editorType,

			// withData
			Repository,
			data,
			fields,
			idField,
			displayField,
			idIx,
			displayIx,

			// withPermissions
			canUser,

			// withDnd
			isDropTarget,
			canDrop,
			isOver,
			dropTargetRef,

			// withPresetButtons
			onChangeColumnsConfig,

			// withSelection
			disableWithSelection,
			selection,
			setSelection,
			selectionMode,
			removeFromSelection,
			addToSelection,
			deselectAll,
			selectRangeTo,
			isInSelection,
			refreshSelection,
			selectNext,
			selectPrev,
			addNextToSelection,
			addPrevToSelection,

			// withInlineEditor
			inlineEditor = null,
			isInlineEditorShown = false,
			onEditorRowClick,

		} = props,
		styles = UiGlobals.styles,
		id = props.id || props.self?.path,
		entities = Repository ? (Repository.isRemote ? Repository.entities : Repository.getEntitiesOnPage()) : data,
		localColumnsConfigKey = id && id + '-localColumnsConfig',
		[hasUnserializableColumns] = useState(() => {
			return !isSerializable(columnsConfig); // (runs only once, when the component is first created)
		}),
		forceUpdate = useForceUpdate(),
		isAddingRaw = useRef(),
		measurementPhaseRaw = useRef(PHASES__INITIAL),
		measuredRowHeightRaw = useRef(null),
		loadCauseRef = useRef(LOAD_CAUSES__UNKNOWN),
		containerRef = useRef(),
		gridRef = useRef(),
		gridContainerRef = useRef(),
		expandedRowsRef = useRef({}),
		cachedDragElements = useRef(),
		dragSelectionRef = useRef([]),
		rowDragSourceItemsRef = useRef({}),
		previousSelectorId = useRef(),
		headerRowRef = useRef(null),
		topToolbarRef = useRef(null),
		measuredRowsRef = useRef([]),
		footerToolbarRef = useRef(null),
		rowRefs = useRef([]),
		previousEntitiesLength = useRef(0),
		handledNavigationIntentRef = useRef(null),
		pendingNavigationIntentRef = useRef(null),
		paginationSelectionGuardRef = useRef({
			source: null,
			pending: new Set(),
			expiresAt: 0,
		}),
		hasRemeasuredAfterRowsAppeared = useRef(false),
		[isInited, setIsInited] = useState(false),
		[isReady, setIsReady] = useState(false),
		[isLoading, setIsLoading] = useState(false),
		[localColumnsConfig, setLocalColumnsConfigRaw] = useState([]),
		[isReorderMode, setIsReorderMode] = useState(false),
		showRowHandle = showSelectHandle || areRowsDragSource || (canRowsReorder && isReorderMode),
		rowLongPressDelay = rowLongPressDelayMs ?? ((areRowsDragSource || canRowsReorder) ? 800 : undefined),
		[lastMeasuredContainerHeight, setLastMeasuredContainerHeight] = useState(0),
		getIsExpanded = (index) => {
			return !!expandedRowsRef.current[index];
		},
		setIsExpanded = (index, isExpanded) => {
			expandedRowsRef.current[index] = isExpanded;
			forceUpdate();
		},
		getLoadCause = () => {
			return loadCauseRef.current || LOAD_CAUSES__UNKNOWN;
		},
		setLoadCause = (cause) => {
			loadCauseRef.current = cause || LOAD_CAUSES__UNKNOWN;
		},
		reloadGrid = (cause = LOAD_CAUSES__UNKNOWN) => {
			if (!Repository) {
				return;
			}
			setLoadCause(cause);
			return Repository.reload();
		},
		setLocalColumnsConfig = (config) => {
			if (localColumnsConfigKey) {
				const localConfig = [...config]; // clone it so we don't alter the original
				if (hasUnserializableColumns) {
					// just save the data needed to later reconstruct the columns
					const usedIds = [];
					_.each(localConfig, (column, ix) => {
						if (!column.id || inArray(column.id, usedIds)) {
							throw Error('When using unserializable columns, each column must have a unique id. ' + localColumnsConfigKey);
						}
						usedIds.push(column.id);
						localConfig[ix] = {
							id: column.id,
							isHidden: !!column.isHidden,
						};
						if (column.w) {
							localConfig[ix].w = column.w;
						}
					});
				}
				setSaved(localColumnsConfigKey, localConfig);
			}

			setLocalColumnsConfigRaw(config);
			if (onChangeColumnsConfig) {
				onChangeColumnsConfig(config);
			}
		},
		onRowClick = (item, e) => {
			if (!canSelectItem(item)) {
				return;
			}
			if (isInlineEditorShown) {
				return;
			}
			if (onRowPress) {
				onRowPress(item, e);
			}
			if (disableWithSelection) {
				return;
			}
			const {
					shiftKey = false,
					metaKey = false,
				 } = e;
			let allowToggle = allowToggleSelection;
			if (metaKey) {
				allowToggle = true;
			}
				
			if (selectionMode === SELECTION_MODE_MULTI) {
				if (shiftKey) {
					if (isInSelection(item)) {
						removeFromSelection(item);
					} else {
						selectRangeTo(item);
					}
				} else {
					if (allowToggle) {
						if (isInSelection(item)) {
							removeFromSelection(item);
						} else {
							addToSelection(item);
						}
					} else {
						if (!isInSelection(item)) {
							// select just this one
							setSelection([item]);
						}
					}
				}
			} else {
				// selectionMode is SELECTION_MODE_SINGLE
				let newSelection = selection;
				if (isInSelection(item)) {
					// Already selected
					if (allowToggle) {
						// Create empty selection
						newSelection = [];
					} else {
						// Do nothing.
					}
				} else {
					// Select it alone
					newSelection = [item];
				}
				if (newSelection) {
					setSelection(newSelection);
				}
			}
		},
		onRefresh = (cause = LOAD_CAUSES__UNKNOWN) => {
			if (!Repository) {
				return;
			}
			const promise = reloadGrid(cause);
			if (promise) { // Some repository types don't use promises
				promise.then(() => {
					setIsLoading(false);
					forceUpdate();
				});
			}
		},
		getFooterToolbarItems = () => {
			// Process additionalToolbarButtons to evaluate functions
			const processedButtons = _.map(additionalToolbarButtons, (config) => {
				const processedConfig = { ...config };
				if (_.isFunction(config.getIsButtonDisabled)) {
					processedConfig.isDisabled = config.getIsButtonDisabled(selection);
				}
				if (_.isFunction(config.getText)) {
					processedConfig.text = config.getText(selection);
				}
				return processedConfig;
			});
			const items = _.map(processedButtons, (config, ix) => getIconButtonFromConfig(config, ix, self));
			if (canRowsReorder && CURRENT_MODE === UI_MODE_WEB && onEdit && (!canUser || canUser(EDIT)) && !isEditorViewOnly) { // DND is currently web-only  TODO: implement for RN
				items.unshift(<IconButton
					{...testProps('reorderBtn')}
					key="reorderBtn"
					parent={self}
					reference="reorderBtn"
					onPress={() => setIsReorderMode(!isReorderMode)}
					icon={isReorderMode ? NoReorderRows : ReorderRows}
					_icon={{
						className: styles.TOOLBAR_ITEMS_COLOR,
					}}
					tooltip="Reorder Rows"
				/>);
			}
			return items;
		},
		isScrollbarPress = (e) => {
			if (CURRENT_MODE !== UI_MODE_WEB) {
				return false;
			}

			const
				nativeEvent = e?.nativeEvent || e,
				clientX = nativeEvent?.clientX,
				clientY = nativeEvent?.clientY;

			if (_.isNil(clientX) || _.isNil(clientY)) {
				return false;
			}

			function isPointOnScrollbar(element) {
				if (!element || typeof element.getBoundingClientRect !== 'function') {
					return false;
				}

				const rect = element.getBoundingClientRect();
				if (clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) {
					return false;
				}

				const verticalScrollbarWidth = element.offsetWidth - element.clientWidth;
				if (verticalScrollbarWidth > 0 && clientX >= (rect.right - verticalScrollbarWidth)) {
					return true;
				}

				const horizontalScrollbarHeight = element.offsetHeight - element.clientHeight;
				if (horizontalScrollbarHeight > 0 && clientY >= (rect.bottom - horizontalScrollbarHeight)) {
					return true;
				}

				return false;
			};

			const currentTarget = e?.currentTarget;
			let target = nativeEvent?.target || e?.target;

			while(target && target !== currentTarget) {
				if (isPointOnScrollbar(target)) {
					return true;
				}
				target = target.parentElement;
			}

			return isPointOnScrollbar(currentTarget);
		},
		canSelectItem = (item) => {
			if (_.isFunction(getCanSelectItem)) {
				return !!getCanSelectItem(item);
			}
			if (_.isFunction(getIsRowSelectable)) {
				return !!getIsRowSelectable(item);
			}
			return true;
		},
		renderRow = (row) => {
			if (row.item.isDestroyed) {
				return null;
			}
			if (row.item.id === 'editor') {
				return inlineEditor;
			}

			let {
					item,
					index,
				} = row,
				isHeaderRow = row.item.id === 'headerRow',
				rowProps = getRowProps && !isHeaderRow ? getRowProps(item) : {},
				isSelected = !isHeaderRow && !disableWithSelection && isInSelection(item),
				renderPressableContent = () => {
					if (isHeaderRow) {
						let headerRow = <GridHeaderRow
												ref={headerRowRef}
												Repository={Repository}
												columnsConfig={localColumnsConfig}
												setColumnsConfig={setLocalColumnsConfig}
												hideNavColumn={hideNavColumn}
												canColumnsSort={canColumnsSort}
												canColumnsReorder={canColumnsReorder}
												canColumnsResize={canColumnsResize}
												setSelection={setSelection}
												gridRef={gridRef}
												isHovered={false}
												isInlineEditorShown={isInlineEditorShown}
												areRowsDragSource={areRowsDragSource}
												showColumnsSelector={showColumnsSelector}
												showRowHandle={showRowHandle}
											/>;
						if (showRowExpander) {
							// align the header row to content rows by adding a spacer that matches the width of the Grid-rowExpander-expandBtn
							headerRow = <HStack className="">
												<Box className="w-[40px]"></Box>
												{headerRow}
											</HStack>;
						}
						return headerRow;
					}
					const
						rowReorderProps = {},
						rowDragProps = {};
					let WhichRow = GridRow,
						rowCanSelect = canSelectItem(item),
						rowCanDrag = false;
					if (CURRENT_MODE === UI_MODE_WEB) { // DND is currently web-only  TODO: implement for RN
						// Create a method that gets an always-current copy of the selection ids
						dragSelectionRef.current = selection;
						const getSelection = () => dragSelectionRef.current;

						const userHasPermissionToDrag = customDragPermission ? (canUser && canUser(customDragPermission)) : (!canUser || canUser(EDIT));
						if (userHasPermissionToDrag) {

							// Determine whether dragging should only be allowed from a handle, based on global default and grid prop override
							let dragFromRowHandleOnly = true;
							if (!_.isNil(areRowsDragFromHandleOnly)) {
								// allow grid props override
								dragFromRowHandleOnly = areRowsDragFromHandleOnly;
							} else if (showRowExpander) {
								// Expand/collapse controls and full-row drag compete for pointer ownership on web.
								// Keep drag on the row handle by default for expandable grids unless explicitly overridden.
								dragFromRowHandleOnly = true;
							} else if (!_.isNil(UiGlobals.gridAreRowsDragFromHandleOnly)) {
								// allow global default when there is no grid-level override or expander safety guard
								dragFromRowHandleOnly = UiGlobals.gridAreRowsDragFromHandleOnly;
							}
							
							// assign event handlers
							if (canRowsReorder && isReorderMode) {
								WhichRow = DragSourceGridRow;
								rowReorderProps.isDragSource = true;
								rowReorderProps.isDragFromHandleOnly = dragFromRowHandleOnly;
								rowReorderProps.dragSourceType = 'row';
								const dragIx = showHeaders ? index - 1 : index;
								rowReorderProps.dragSourceItem = {
									id: item.id,
									getSelection,
									isInSelection,
									sourceComponentRef: gridRef, // Reference to the originating component
									onDrag: (dragState) => {
										onRowReorderDrag(dragState, dragIx);
									},
								};
								// Add custom drag preview options
								if (dragPreviewOptions) {
									rowReorderProps.dragPreviewOptions = dragPreviewOptions;
								}
								// Add drag preview rendering
								rowReorderProps.getDragProxy = getCustomDragProxy ?
									(dragItem) => getCustomDragProxy(item, getSelection()) :
									null; // Let GlobalDragProxy handle the default case
								rowReorderProps.onDragEnd = onRowReorderEnd;
								rowCanDrag = true;
							} else {
								// Don't allow drag/drop from withDnd while reordering
								if (areRowsDragSource && (!canRowDrag || canRowDrag(item))) {
									WhichRow = DragSourceGridRow;
									rowDragProps.isDragSource = true;
									rowDragProps.dragSourceType = rowDragSourceType;
									rowDragProps.isDragFromHandleOnly = dragFromRowHandleOnly;
									if (getRowDragSourceItem) {
										rowDragProps.dragSourceItem = getRowDragSourceItem(item, getSelection, isInSelection, rowDragSourceType) || {};
										Object.assign(rowDragProps.dragSourceItem, {
											id: rowDragProps.dragSourceItem.id || item.id,
											item: rowDragProps.dragSourceItem.item || item,
											getSelection: typeof rowDragProps.dragSourceItem.getSelection === 'function' ? rowDragProps.dragSourceItem.getSelection : getSelection,
											isInSelection: typeof rowDragProps.dragSourceItem.isInSelection === 'function' ? rowDragProps.dragSourceItem.isInSelection : isInSelection,
											type: rowDragProps.dragSourceItem.type || rowDragSourceType,
											sourceComponentRef: rowDragProps.dragSourceItem.sourceComponentRef || gridRef,
										});
									} else {
										const sourceItemId = item?.id || index;
										if (!rowDragSourceItemsRef.current[sourceItemId]) {
											rowDragSourceItemsRef.current[sourceItemId] = {};
										}
										rowDragProps.dragSourceItem = rowDragSourceItemsRef.current[sourceItemId];
										Object.assign(rowDragProps.dragSourceItem, {
											id: item.id,
											item,
											getSelection,
											isInSelection,
											type: rowDragSourceType,
											sourceComponentRef: gridRef, // Reference to the originating component
										});
									}
									rowDragProps.dragSourceItem.onDragStart = () => {
										if (!isInSelection(item)) { // get updated isSelected (will be stale if using one in closure)
											// reset the selection to just this one node if it's not already selected
											setSelection([item]);
										}
										if (onDragStart) {
											onDragStart(item, rowDragProps.dragSourceItem);
										}
									};
									if (canRowDrag) {
										rowDragProps.canDrag = () => canRowDrag(item, rowDragProps.dragSourceItem);
									}
									
									// Add custom drag preview options
									if (dragPreviewOptions) {
										rowDragProps.dragPreviewOptions = dragPreviewOptions;
									}

									// Add onDragEnd callback
									if (onDragEnd) {
										rowDragProps.onDragEnd = onDragEnd;
									}

									// Add drag preview rendering
									rowDragProps.getDragProxy = getCustomDragProxy ? 
										(dragItem) => getCustomDragProxy(item, getSelection()) :
										null; // Let GlobalDragProxy handle the default case

									rowCanDrag = true;
								}
								if (areRowsDropTarget) {
									WhichRow = DropTargetGridRow;
									rowDragProps.isDropTarget = true;
									rowDragProps.dropTargetAccept = dropTargetAccept;
									rowDragProps.onDrop = (droppedItem) => {
										// NOTE: item is sometimes getting destroyed, but it still as the id, so you can still use it
										onRowDrop(item, droppedItem); // item is what it was dropped on; droppedItem is the dragSourceItem defined above
									};
									if (canRowAcceptDrop && typeof canRowAcceptDrop === 'function') {
										const validateDrop = (droppedItem) => canRowAcceptDrop(item, droppedItem);
										rowDragProps.canDrop = (droppedItem, monitor) => validateDrop(droppedItem);
										rowDragProps.validateDrop = validateDrop;
									}
								}
								if (areRowsDragSource && areRowsDropTarget) {
									WhichRow = DragSourceDropTargetGridRow;
								}
							}
						}

					}
					
					// assign ref for row height measurement during measurement phase
					let rowRef = null;
					if (autoAdjustPageSizeToHeight && getMeasurementPhase() === PHASES__MEASURING && 
						!isHeaderRow && index >= 1) { // Sample all data rows (index 1+)
						const refIndex = index - 1; // Convert to 0-based index
						
						// Create ref if it doesn't exist
						if (!rowRefs.current[refIndex]) {
							rowRefs.current[refIndex] = createRef();
						}
						rowRef = rowRefs.current[refIndex];
						
						if (rowRef && !measuredRowsRef.current.includes(rowRef)) {
							measuredRowsRef.current.push(rowRef);
						}
					}
					
					return <WhichRow
									ref={rowRef}
									columnsConfig={localColumnsConfig}
									columnProps={columnProps}
									fields={fields}
									rowProps={rowProps}
									hideNavColumn={hideNavColumn}
									isRowSelectable={isRowSelectable}
									isRowHoverable={isRowHoverable}
									isSelected={isSelected}
									useCssHover={showHovers && CURRENT_MODE === UI_MODE_WEB}
									areCellsScrollable={areCellsScrollable}
									showHovers={showHovers}
									showRowHandle={showRowHandle}
									isRowTextSelectable={isRowTextSelectable}
									rowCanSelect={rowCanSelect}
									rowCanDrag={rowCanDrag}
									index={index}
									alternatingInterval={alternatingInterval}
									alternateRowBackgrounds={alternateRowBackgrounds}
									bg={bg}
									item={item}
									isInlineEditorShown={isInlineEditorShown}
									{...rowReorderProps}
									{...rowDragProps}

									key1={item.id}
								/>;
				};

			const dataSet = {};
			if (UiGlobals.useTestProps) {
				dataSet.ix = index;
			}
			let rowComponent =
				<Pressable
					dataSet={dataSet}
					{...testProps(getRowTestId ? getRowTestId(row) : ((Repository ? Repository.schema.name : 'GridRow') + '-' + item?.id))}
					delayLongPress={rowLongPressDelay}
					onPress={(e) => {
						if (e.preventDefault && e.cancelable) {
							e.preventDefault();
						}
						if (isHeaderRow) {
							return
						}
						if (CURRENT_MODE === UI_MODE_WEB) {
							switch (e.detail) {
								case SINGLE_CLICK:
									onRowClick(item, e); // sets selection
									if (onEditorRowClick) {
										onEditorRowClick(item, index, e);
									}
									break;
								case DOUBLE_CLICK:
									if (isReorderMode) {
										return; // don't allow double-clicks while in reorder mode
									}
									if (editorType === EDITOR_TYPE__SIDE) {
										// For side-editors, a double-click just acts like a single click
										if (!getIsEditorShown()) {
											onRowClick(item, e); // sets selection
										}
									} else {
										if (!isSelected) { // If a row was already selected when double-clicked, the first click will deselect it,
											onRowClick(item, e); // so reselect it
										}
										if (UiGlobals.doubleClickingGridRowOpensEditorInViewMode) { // global setting
											if (onView) {
												if (canUser && !canUser(VIEW)) { // permissions
													return;
												}
												onView(!props.isEditorViewOnly);
											}
										} else {
											let canDoEdit = false,
												canDoView = false;
											if (onEdit && canUser && canUser(EDIT) && (!canRecordBeEdited || canRecordBeEdited(selection)) && !props.disableEdit && !isEditorViewOnly) {
												canDoEdit = true;
											} else
											if (onView && canUser && canUser(VIEW) && !props.disableView) {
												canDoView = true;
											}

											if (canDoEdit) {
												onEdit();
											} else if (canDoView) {
												onView();
											}
										}

									}

									break;
								case TRIPLE_CLICK:
									break;
								default:
							}
						} else if (CURRENT_MODE === UI_MODE_NATIVE) {
							onRowClick(item, e); // sets selection
							if (onEditorRowClick) {
								onEditorRowClick(item, index, e);
							}
						}
					}}
					onLongPress={(e) => {
						if (isScrollbarPress(e)) {
							if (e.preventDefault && e.cancelable) {
								e.preventDefault();
							}
							if (e.stopPropagation) {
								e.stopPropagation();
							}
							return;
						}
						if (e.preventDefault && e.cancelable) {
							e.preventDefault();
						}
						if (isHeaderRow || isReorderMode) {
							return
						}
						if (selection && selection[0] && selection[0].isRemotePhantom) {
							return; // block context menu or changing selection when a remote phantom is already selected
						}
						
						// context menu
						let newSelection = selection;
						if (!isInSelection(item)) {
							newSelection = [item];
							if (!disableWithSelection) {
								setSelection(newSelection);
							}
						}
						if (onEditorRowClick) { // e.g. inline editor
							onEditorRowClick(item, index, e);
						}
						if (onContextMenu) {
							onContextMenu(item, e, newSelection);
						}
					}}
					onContextMenu={(e) => {
						// web only; happens before onLongPress triggers
						// different behavior here than onLongPress:
						// if user clicks on a header row or phantom record, or if onContextMenu is not set, pass to the browser's context menu
						if (isScrollbarPress(e)) {
							if (e.preventDefault && e.cancelable) {
								e.preventDefault();
							}
							if (e.stopPropagation) {
								e.stopPropagation();
							}
							return;
						}
						if (isHeaderRow || isReorderMode) {
							return
						}
						if (selection && selection[0] && selection[0].isRemotePhantom) {
							return; // block context menu or changing selection when a remote phantom is already selected
						}
						if (onContextMenu) {
							e.preventDefault();
							e.stopPropagation(); // disallow browser's default behavior for context menu

							// if the right-clicked item is not in the current selection,
							// set the selection only to this one item.
							let newSelection = selection;
							if (!isInSelection(item)) {
								newSelection = [item];
								if (!disableWithSelection) {
									setSelection(newSelection);
								}
							}

							onContextMenu(item, e, newSelection);
						}
					}}
					className={clsx(
						'Pressable',
						'Row',
						'flex-row',
						'grow',
						'max-h-[80px]',
						'focus:outline-none', // hide the focus outline
						'focus-visible:outline-none',
					)}
				>
					{renderPressableContent()}
				</Pressable>;

			if (showRowExpander && !isHeaderRow) {
				const isExpanded = getIsExpanded(index);
				let className = clsx(
					'Grid-rowExpander',
					'w-full',
					'flex-none',
				);
				if (rowProps?.className) {
					className += ' ' + rowProps.className;
				}
				rowComponent = <VStack className={className}>
									<HStack
										className={clsx(
											'Grid-rowExpander-HStack',
											'w-full',
											'grow',
										)}
									>
										<ExpandButton
											{...testProps((Repository ? Repository.schema.name : 'GridRow') + '-expandBtn-' + item?.id)}
											isExpanded={isExpanded}
											onToggle={() => setIsExpanded(index, !isExpanded)}
											_icon={{
												size: 'sm',
											}}
											className={clsx(
												'Grid-rowExpander-expandBtn',
												styles.GRID_EXPAND_BTN_CLASSNAME,
											)}
											tooltip="Expand/Contract Row"
										/>
										{rowComponent}
									</HStack>
									{isExpanded ? getExpandedRowContent(row) : null}
								</VStack>
			}
			return rowComponent;
		},
		getOverState = (rows, currentY, mouseX) => {
			// determines which row the mouse is over
			// and whether the marker should be moved to the top or bottom of the row
			let newIx = -1,
				useBottom = false;
			_.each(rows, (row, ix) => {
				const
					rect = row.getBoundingClientRect(),
					{
						top,
						bottom,
						height,
					} = rect,
					isOver = (
						mouseX >= rect.left &&
						mouseX <= rect.right &&
						currentY >= rect.top &&
						currentY <= rect.bottom
					);
				if (isOver) {
					newIx = ix;

					const
						halfHeight = height / 2,
						isOverTopHalf = currentY < top + halfHeight;

					useBottom = !isOverTopHalf;

					return false;
				}
			});
			return {
				ix: newIx,
				useBottom,
			};
		},
		buildCachedDragElements = (dragState) => {
			const {
					canDrag,
					isDragging,
					clientOffset,
					sourceClientOffset,
				} = dragState,

				scrollRef = gridRef.current._listRef._scrollRef,
				isUsingScroll = scrollRef.childNodes[0].style.overflow === 'auto',
				flatlist = isUsingScroll ? scrollRef.childNodes[0] : scrollRef,
				flatlistRect = flatlist.getBoundingClientRect(),
				rows = _.filter(flatlist.childNodes, (childNode, ix) => {
					const
						isZeroHeight = childNode.getBoundingClientRect().height === 0,
						isHeader = showHeaders && ix === 0;
					return !isZeroHeight && !isHeader;
				}),
				{ ix, useBottom } = getOverState(rows, clientOffset.y, clientOffset.x);


			// Render marker showing destination location
			const marker = document.createElement('div');
			marker.style.position = 'absolute';
			marker.style.top = '0px';
			marker.style.height = '8px';
			marker.style.width = flatlistRect.width + 'px';
			marker.style.backgroundColor = '#ccc';
			flatlist.appendChild(marker);
			
			if (ix !== -1) {
				marker.style.visibility = 'visible';
				const
					rowContainerRect = rows[ix].getBoundingClientRect(),
					top = (useBottom ? rowContainerRect.bottom : rowContainerRect.top) 
							- flatlistRect.top 
							- (flatlist.style.borderWidth ? parseInt(flatlist.style.borderWidth) : 0); // get relative Y position
				marker.style.top = top + 'px';
			} else {
				marker.style.visibility = 'hidden';
			}

			return { ix, useBottom, marker, rows };
		},
		onRowReorderDrag = (dragState, dragIx) => {
			// initial setup
			if (!cachedDragElements.current) {
				cachedDragElements.current = buildCachedDragElements(dragState);
			}

			const {
					canDrag,
					isDragging,
					clientOffset,
					sourceClientOffset,
				} = dragState,
				{ marker, rows, } = cachedDragElements.current,
				flatlist = gridRef.current._listRef._scrollRef.childNodes[0],
				flatlistRect = flatlist.getBoundingClientRect(),
				{ ix, useBottom } = getOverState(rows, clientOffset.y, clientOffset.x);

			// move marker to new location
			if (ix !== -1) {
				marker.style.visibility = 'visible';
				const
					rowContainerRect = rows[ix].getBoundingClientRect(),
					top = (useBottom ? rowContainerRect.bottom : rowContainerRect.top) 
							- flatlistRect.top 
							- (flatlist.style.borderWidth ? parseInt(flatlist.style.borderWidth) : 0); // get relative Y position
				marker.style.top = top + 'px';
			} else {
				marker.style.visibility = 'hidden';
			}

			cachedDragElements.current = { ix, useBottom, marker, rows, dragIx };
		},
		onRowReorderEnd = (item, monitor) => {
			const
				{ ix: dropIx, useBottom, marker, rows, dragIx } = cachedDragElements.current,
				selectionList = item?.getSelection ? item.getSelection() : (dragSelectionRef.current || selection || []);
			if (dropIx === -1) {
				marker.remove();
				cachedDragElements.current = null;
				return;
			}

			const
				// normalize the current selection to ids
				itemsList = Repository ? entities : data,
				dragItem = Repository ? Repository.getByIx(dragIx) : itemsList?.[dragIx],
				selectionIds = _.compact(_.map(selectionList, (selectedItem) => {
					if (!selectedItem) {
						return null;
					}
					if (_.isObject(selectedItem)) {
						return Repository ? selectedItem.id : selectedItem[idIx];
					}
					return selectedItem;
				})),
				// decide if we're moving the selected items or just the dragged item
				dragItemId = dragItem ? (Repository ? dragItem.id : dragItem[idIx]) : null,
				useSelection = !!(dragItemId && selectionIds.includes(dragItemId)),
				dragItems = useSelection ? selectionIds : (dragItemId ? [dragItemId] : []),
				// get the indices of the selected items
				selectedIndicesRaw = Repository
					? _.map(dragItems, (id) => itemsList?.findIndex((item) => item?.id === id))
					: _.map(dragItems, (id) => itemsList?.findIndex((item) => item?.[idIx] === id)),
				selectedIndices = _.uniq(_.filter(selectedIndicesRaw, (ix) => ix > -1)).sort((a, b) => a - b),
				selectedIndicesSet = new Set(selectedIndices),
				insertionIndexOriginal = useBottom ? dropIx + 1 : dropIx,
				// get the drop record
				dropRecord = Repository ? Repository.getByIx(dropIx) : itemsList?.[dropIx],
				dropRecordId = dropRecord ? (Repository ? dropRecord.id : dropRecord[idIx]) : null,
				// decide if we should move
				shouldMove = !dropRecordId || !selectionIds.includes(dropRecordId);

			if (shouldMove && selectedIndices.length) {
				if (Repository) {
					if (!Repository.isDestroyed) {
						if (dropRecord && dragItems.length) {
							Repository.reorder(dragItems, dropRecord, useBottom ? DROP_POSITION_AFTER : DROP_POSITION_BEFORE);
						}
					}
				} else if (itemsList && itemsList.length) {
					const
						removedBefore = _.filter(selectedIndices, (ix) => ix < insertionIndexOriginal).length,
						insertionIndex = insertionIndexOriginal - removedBefore,
						selectedItems = _.map(selectedIndices, (ix) => itemsList[ix]),
						remainingItems = _.filter(itemsList, (entry, ix) => !selectedIndicesSet.has(ix));
					remainingItems.splice(insertionIndex, 0, ...selectedItems);
					itemsList.splice(0, itemsList.length, ...remainingItems);
				}
			}

			marker.remove();
			cachedDragElements.current = null;
		},
		applySelectorSelected = () => {
			if (disableSelectorSelected || !selectorId) {
				return
			}

			if (previousSelectorId.current && selectorId !== previousSelectorId.current) {
				Repository.pauseEvents();
				Repository.clearFilters(previousSelectorId.current);
				Repository.resumeEvents();
			}
			previousSelectorId.current = selectorId;

			let value = null;
			if (selectorSelected) {
				value = selectorSelected[selectorSelectedField];
			}
			if (noSelectorMeansNoResults && _.isEmpty(selectorSelected)) {
				value = 'NO_MATCHES';
			}

			Repository.filter(selectorId, value, false); // false so it doesn't clear existing filters
		},
		onGridKeyDown = (e) => {
			if (isInlineEditorShown) {
				return;
			}
			if (disableWithSelection) {
				return;
			}
			const {
					shiftKey = false,
				} = e;
			if (selectionMode === SELECTION_MODE_MULTI && shiftKey) {
				switch(e.key) {
					case 'ArrowDown':
						e.preventDefault();
						addNextToSelection();
						break;
					case 'ArrowUp':
						e.preventDefault();
						addPrevToSelection();
						break;
				}
			} else {
				// selectionMode is SELECTION_MODE_SINGLE
				switch(e.key) {
					case 'Enter':
						// NOTE: This is never being reached.
						// The event is getting captured somwhere else,
						// but I can't find where.
						// e.preventDefault();
						
						// launch inline or windowed editor
						// const p = props;
						// debugger;
						break;
					case 'ArrowDown':
						e.preventDefault();
						selectNext();
						break;
					case 'ArrowUp':
						e.preventDefault();
						selectPrev();
						break;
				}
			}
		},
		showColumnsSelector = () => {
			const
				modalItems = _.map(localColumnsConfig, (config, ix) => {
					return {
						name: config.id,
						label: config.header,
						type: config.isHidable ? 'Checkbox' : 'Text',
						isEditable: config.isHidable ?? false,
					};
				}),
				startingValues = (() => {
					const startingValues = {};
					_.each(localColumnsConfig, (config) => {
						const value = !config.isHidden; // checkbox implies to show it, so flip the polarity
						startingValues[config.id] = config.isHidable ? value : 'Always shown';
					});
					return startingValues;
				})();
			
			showModal({
				title: 'Columns Selector',
				canClose: true,
				includeCancel: false,
				maxH: 800,
				w: 350,
				isBodyScrollable: false,
				body: <Form
							editorType={EDITOR_TYPE__PLAIN}
							disableLabelStacking={true}
							alwaysShowCancelButton={true}
							columnDefaults={{
								labelWidth: '250px',
							}}
							items={[
								{
									name: 'instructions',
									type: 'DisplayField',
									text: 'Please select which columns to show in the grid.',
									className: 'mb-3',
								},
								{
									type: 'FieldSet',
									title: 'Columns',
									reference: 'columns',
									showToggleAllCheckbox: true,
									items: [
										...modalItems,
									],
								}
							]}
							startingValues={startingValues}
							onSave={(values)=> {
								hideModal();

								const newColumnsConfig = _.cloneDeep(localColumnsConfig);
								_.each(newColumnsConfig, (config, ix) => {
									if (config.isHidable) {
										newColumnsConfig[ix].isHidden = !values[config.id]; // checkbox implies to show it, so flip the polarity
									}
								});
								setLocalColumnsConfig(newColumnsConfig);
							}}
							onCancel={() => {
								hideModal();
							}}
						/>,
			});
		},

		// These methods relate to auto-pageSize measurement and adjustment:
		getMeasurementPhase = () => {
			return measurementPhaseRaw.current;
		},
		setMeasurementPhase = (phase) => {
			measurementPhaseRaw.current = phase;
			forceUpdate();
		},
		getMeasuredRowHeight = () => {
			return measuredRowHeightRaw.current;
		},
		setMeasuredRowHeight = (height) => {
			measuredRowHeightRaw.current = height;
			forceUpdate();
		},
		calculatePageSize = (containerHeight, useActualMeasurements = false) => {
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, calculatePageSize A containerHeight=${containerHeight}, useActualMeasurements=${useActualMeasurements}, measuredRowHeight=${getMeasuredRowHeight()}`);
			}
			// Phase 1: Initial calculation using estimated heights
			if (!useActualMeasurements || getMeasurementPhase() === PHASES__INITIAL) {
				const
					headerRowHeight = showHeaders ? 50 : 0,
					topToolbarHeight = topToolbar ? 50 : 0, // Estimate top toolbar height
					footerHeight = !disablePagination ? 50 : 0,
					availableHeight = containerHeight - topToolbarHeight - headerRowHeight - footerHeight,
					maxClassNormal = styles.GRID_ROW_MAX_HEIGHT_NORMAL, // e.g. max-h-[40px]
					rowNormalHeight = parseInt(maxClassNormal.match(/\d+/)[0]);
				
				let pageSize = Math.floor(availableHeight / rowNormalHeight);
				// Add 20% buffer for better measurement accuracy
				pageSize = Math.floor(pageSize * 1.2);
				if (pageSize < 1) {
					pageSize = 1;
				}
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, calculatePageSize B using ESTIMATED heights, pageSize=${pageSize}`);
				}
				return pageSize;
			}
			
			// Phase 3: Optimized calculation using actual measurements
			if (useActualMeasurements && getMeasurementPhase() === PHASES__OPTIMIZED && getMeasuredRowHeight()) {
				let actualTopToolbarHeight = 0,
					actualHeaderHeight = 0,
					actualFooterHeight = 0,
					actualRowHeight = getMeasuredRowHeight();
				
				if (topToolbar && topToolbarRef.current) {
					actualTopToolbarHeight = topToolbarRef.current.offsetHeight || topToolbarRef.current.clientHeight || 50;
				}
				if (showHeaders && headerRowRef.current) {
					actualHeaderHeight = headerRowRef.current.offsetHeight || headerRowRef.current.clientHeight || 50;
				}
				if (!disablePagination && footerToolbarRef.current) {
					actualFooterHeight = footerToolbarRef.current.offsetHeight || footerToolbarRef.current.clientHeight || 50;
				}
				
				const availableHeight = containerHeight - actualTopToolbarHeight - actualHeaderHeight - actualFooterHeight;
				let pageSize = Math.floor(availableHeight / actualRowHeight);
				
				if (pageSize < 1) {
					pageSize = 1;
				}
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, calculatePageSize C using ACTUAL heights, pageSize=${pageSize}`);
				}
				return pageSize;
			}
			
			// Fallback to Phase 1 logic
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, calculatePageSize D fallback to ESTIMATED heights by calling calculatePageSize(${containerHeight}, false)`);
			}
			return calculatePageSize(containerHeight, false);
		},
		measureActualRowHeights = () => {
			if (!gridContainerRef.current) {
				return null;
			}
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, measureActualRowHeights A`);
			}

			const measuredRows = measuredRowsRef.current.filter(ref => ref && ref.current);
			if (measuredRows.length === 0) {
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, measureActualRowHeights B no rows to measure`);
				}
				return null;
			}
			
			let totalHeight = 0;
			let measuredCount = 0;

			if (CURRENT_MODE === UI_MODE_WEB) {
				// Web: Use DOM measurement APIs
				_.each(measuredRows, (rowRef) => {
					if (rowRef.current) {
						const height = rowRef.current.offsetHeight || rowRef.current.clientHeight;
						if (height > 0) {
							totalHeight += height;
							measuredCount++;
						}
					}
				});
			} else if (CURRENT_MODE === UI_MODE_NATIVE) {
				// React Native: Use measure API with promises
				return new Promise((resolve) => {
					let completed = 0;
					const measurements = [];
					
					_.each(measuredRows, (rowRef) => {
						if (rowRef.current && rowRef.current.measure) {
							rowRef.current.measure((x, y, width, height) => {
								if (height > 0) {
									measurements.push(height);
								}
								completed++;
								
								if (completed === measuredRows.length) {
									if (measurements.length > 0) {
										const averageHeight = measurements.reduce((sum, h) => sum + h, 0) / measurements.length;
										if (DEBUG) {
											console.log(`[Grid] Measured actual row height: ${averageHeight}px from ${measurements.length} measured rows`);
										}

										// Clear measured refs for next measurement cycle
										measuredRowsRef.current = [];
										
										resolve(averageHeight);
									} else {
										resolve(null);
									}
								}
							});
						} else {
							completed++;
							if (completed === measuredRows.length && measurements.length === 0) {
								resolve(null);
							}
						}
					});
					
					// Timeout fallback
					setTimeout(() => {
						if (measurements.length > 0) {
							const averageHeight = measurements.reduce((sum, h) => sum + h, 0) / measurements.length;
							if (DEBUG) {
								log(`[Grid] Measured actual row height (timeout): ${averageHeight}px from ${measurements.length} measured rows`);
							}
							measuredRowsRef.current = [];
							resolve(averageHeight);
						} else {
							resolve(null);
						}
					}, 200);
				});
			}
			
			if (measuredCount > 0) {
				const averageHeight = totalHeight / measuredCount;

				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, measureActualRowHeights C averageHeight=${averageHeight}, measuredCount=${measuredCount}`);
				}

				// Clear measured refs for next measurement cycle
				measuredRowsRef.current = [];
				
				return averageHeight;
			}
			
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, measureActualRowHeights D measuredCount=0`);
			}
			return null;
		},
		applyMeasuredRowHeight = (averageHeight) => {
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, applyMeasuredRowHeight A averageHeight=${averageHeight}, lastMeasuredContainerHeight=${lastMeasuredContainerHeight}, setMeasurementPhase(${PHASES__OPTIMIZED})`);
			}

			// Always transition to optimized phase, even if measurement failed
			setMeasurementPhase(PHASES__OPTIMIZED);
			
			if (averageHeight) {
				setMeasuredRowHeight(averageHeight);
				
				// Recalculate pageSize with actual measurements
				if (lastMeasuredContainerHeight > 0) {
					if (editorType === EDITOR_TYPE__INLINE && (getIsEditorShown() || isAddingRaw.current)) {
						if (DEBUG) {
							console.log(`${getMeasurementPhase()}, applyMeasuredRowHeight B skip setPageSize while inline editor is active`);
						}
						return;
					}
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, applyMeasuredRowHeight B call calculatePageSize(${lastMeasuredContainerHeight}, true)`);
					}
					const newPageSize = calculatePageSize(lastMeasuredContainerHeight, true);
					if (newPageSize !== Repository.pageSize) {
						if (DEBUG) {
							console.log(`${getMeasurementPhase()}, applyMeasuredRowHeight B Repository.setPageSize(${newPageSize})`);
						}
						startAutoPageSizeSelectionGuard();
						Repository.setPageSize(newPageSize);
					}
				}
			} else {
				if (DEBUG) {
					console.log(`[Grid] Row height measurement failed or unavailable - using estimated pageSize`);
				}
				// Keep the current estimated pageSize, just hide the loading overlay
			}
		},
		adjustPageSizeToHeight = (containerHeight, forceRemeasure = false) => {
			if (!Repository || Repository.isDestroyed) { // This method gets delayed, so it's possible for Repository to have been destroyed. Check for this
				return;
			}
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A forceRemeasure=${forceRemeasure}`);
			}

			let doAdjustment = autoAdjustPageSizeToHeight;
			if (!_.isNil(UiGlobals.autoAdjustPageSizeToHeight) && !UiGlobals.autoAdjustPageSizeToHeight) {
				// allow global override to prevent this auto adjustment
				doAdjustment = false;
			}
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A2 doAdjustment=${doAdjustment}, autoAdjustPageSizeToHeight=${autoAdjustPageSizeToHeight}, UiGlobals.autoAdjustPageSizeToHeight=${UiGlobals.autoAdjustPageSizeToHeight}, containerHeight=${containerHeight}`);
			}
			
			// Only proceed if height changed significantly or forced
			const
				heightChanged = Math.abs(containerHeight - lastMeasuredContainerHeight) > 5, // 5px tolerance
				isFirstMeasurement = lastMeasuredContainerHeight === 0;
			if (containerHeight > 0 && (isFirstMeasurement || heightChanged || forceRemeasure)) {
				if (editorType === EDITOR_TYPE__INLINE && (getIsEditorShown() || isAddingRaw.current)) {
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A4 inline editor active, skipping remeasurement`);
					}
					return;
				}
				if (editorType === EDITOR_TYPE__SIDE && getIsEditorShown()) {
					// When side editor is shown, skip adjustment to avoid layout thrashing
					console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A4 height changed significantly, but side editor is shown, skipping remeasurement`);
					return;
				}
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A4 height changed significantly, proceeding with remeasurement`);
				}
				
				if (doAdjustment) {
					setLastMeasuredContainerHeight(containerHeight);
					
					// Phase 1: Initial calculation with buffer
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight B call calculatePageSize(${containerHeight}, false)`);
					}
					const
						useActualMeasurements = (getMeasurementPhase() === PHASES__OPTIMIZED && getMeasuredRowHeight()),
						pageSize = calculatePageSize(containerHeight, useActualMeasurements);
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight C containerHeight=${containerHeight}, pageSize=${pageSize}, currentPageSize=${Repository.pageSize}`);
					}

					if (pageSize !== Repository.pageSize) {
						if (DEBUG) {
							console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight D Repository.setPageSize(${pageSize})`);
						}
						startAutoPageSizeSelectionGuard();
						Repository.setPageSize(pageSize);
					}
				}
				
				// Trigger Phase 2: Enable measurement mode after render
				if (getMeasurementPhase() === PHASES__INITIAL) {
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight E setMeasurementPhase(${PHASES__MEASURING})`);
					}
					setMeasurementPhase(PHASES__MEASURING);
				}
			} else {
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, adjustPageSizeToHeight A5 height unchanged, skipping remeasurement`);
				}
			}
		},
		debouncedAdjustPageSizeToHeight = useCallback(_.debounce(adjustPageSizeToHeight, 200), []),

		// These methods guard for selection/pagination interaction
		// (If user makes a selection during the auto-pageSize adjustment, 
		// we don't want to clear the selection if the current selection 
		// would still be valid with the new page size):
		clearPaginationSelectionGuard = () => {
			paginationSelectionGuardRef.current = {
				source: null,
				pending: new Set(),
				expiresAt: 0,
			};
		},
		startAutoPageSizeSelectionGuard = () => {
			if (disableWithSelection || !deselectAll) {
				return;
			}
			paginationSelectionGuardRef.current = {
				source: 'autoPageSize',
				pending: new Set(['changePage', 'changePageSize',]),
				expiresAt: Date.now() + 5000,
			};
		},
		consumePaginationSelectionGuard = (eventType) => {
			const guard = paginationSelectionGuardRef.current;
			if (guard.source !== 'autoPageSize') {
				return false;
			}
			if (Date.now() > guard.expiresAt) {
				clearPaginationSelectionGuard();
				return false;
			}
			if (!guard.pending.has(eventType)) {
				return false;
			}

			guard.pending.delete(eventType);

			if (!guard.pending.size) {
				clearPaginationSelectionGuard();
			}

			return true;
		};

	function selectPendingNavigationRecord() {
		// this function attempts to select the record specified by the pending navigation intent, if it exists in the repository.
		const intent = pendingNavigationIntentRef.current;
		if (!intent) {
			return;
		}

		// Repository loads and filter callbacks can finish in either order, so
		// leave the intent pending until the requested record is available.
		const record = Repository.getById(intent.id);
		if (!record) {
			return;
		}

		pendingNavigationIntentRef.current = null;
		self.setSelection([record]);
		onNavigationIntentHandled?.();
	}

	if (forceLoadOnRender && disableLoadOnRender) {
		throw new Error('incompatible config! forceLoadOnRender and disableLoadOnRender cannot both be true');
	}

	useEffect(() => {
		if (navigationIntent?.type !== 'SHOW_RECORD') {
			return;
		}
		if (handledNavigationIntentRef.current === navigationIntent) {
			return;
		}
		if (!self?.setFilters) {
			throw new Error('SHOW_RECORD requires a grid with filters enabled.');
		}

		// Replace the complete visible filter set so q identifies the requested
		// record and no unrelated UI filters continue hiding it.
		handledNavigationIntentRef.current = navigationIntent;
		pendingNavigationIntentRef.current = navigationIntent;
		self.setFilters(
			[{ // filters
				field: 'q',
				title: 'Search all text fields',
				type: 'Input',
				value: 'id:' + navigationIntent.id,
			}],
			true, // doSetSlots
			false, // save
			selectPendingNavigationRecord // callback (this may run before the refreshed repository contains the record. Repository.load's handler will retry if selection is still pending.
		);
	}, [navigationIntent, onNavigationIntentHandled, self, Repository]);

	useEffect(() => {
		if (!isInited) {
			// first call, Repository.pauseEvents, while we render placeholder so we get container dimensions
			if (Repository) {
				if (Repository.isRemote) {
					Repository.isAutoLoad = false;
				}
				if (DEBUG) {
					console.log(`${getMeasurementPhase()}, useEffect 1 - first call, Repository.pauseEvents, while we render placeholder to get container dimensions`);
				}
				Repository.pauseEvents();
			}
			return () => {};
		}

		(async () => {
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, useEffect 1 - second call, do other necessary column setup`);
			}
			// second call, do other necessary column setup
			let columnsConfigVariable = columnsConfig,
				localColumnsConfig = [],
				savedLocalColumnsConfig,
				calculateLocalColumnsConfig = false;
			if (localColumnsConfigKey && !UiGlobals.disableSavedColumnsConfig && !disableSavedColumnsConfig) {
				savedLocalColumnsConfig = await getSaved(localColumnsConfigKey);
			}

			if (!savedLocalColumnsConfig || hasUnserializableColumns) {
				calculateLocalColumnsConfig = true;
			}
			if (calculateLocalColumnsConfig) {
				if (_.isFunction(columnsConfigVariable)) {
					columnsConfigVariable = columnsConfigVariable();
				}
				if (_.isEmpty(columnsConfigVariable)) {
					if (Repository) {
						// create a column for the displayProperty
						localColumnsConfig.push({
							fieldName: Repository.schema.model.displayProperty,
						});
					} else {
						localColumnsConfig.push({
							fieldName: displayField,
						});
					}
				} else {
					_.each(columnsConfigVariable, (columnConfig) => {
						if (!_.isPlainObject(columnConfig)) {
							localColumnsConfig.push(columnConfig);
							return;
						}
	
						const
							defaults = {
								isEditable: false,
								isReorderable: true,
								isResizable: true,
								isSortable: true,
								isHidden: inArray(columnConfig.id, defaultHiddenColumns),
								isHidable: true,
								isOver: false,
							},
							config = _.assign({}, defaults, columnConfig);
						
						if (!(config.w || config.width) && !config.flex) {
							// Neither is set
							config.w = 100; // default
						} else if (config.flex && (config.w || config.width)) {
							// Both are set. Width overrules flex.
							delete config.flex;
						}
	
						localColumnsConfig.push(config);
					});
				}
			}

			if (savedLocalColumnsConfig) {
				if (!hasUnserializableColumns) {
					// just use the saved config without any further processing
					localColumnsConfig = savedLocalColumnsConfig;

				} else {
					// Conform the calculated localColumnsConfig to the saved config.
					// This should allow us to continue using non-serializable configurations after a refresh
					const reconstructedLocalColumnsConfig = savedLocalColumnsConfig
						.map((savedConfig) => {
							const columnConfig = localColumnsConfig.find(localConfig => localConfig.id === savedConfig.id);
							if (!columnConfig) {
								console.warn(`Column with id '${savedConfig.id}' not found in current config, skipping`);
								return null; // Return null for missing columns
							}
							_.assign(columnConfig, savedConfig);
							return columnConfig;
						})
						.filter(Boolean); // Remove null entries


					localColumnsConfig = reconstructedLocalColumnsConfig;
				}
			}

			setLocalColumnsConfig(localColumnsConfig);

			if (onRender) {
				onRender(self)
			}
			setIsReady(true);
		})();

		if (!Repository) {
			return () => {};
		}

		// set up @onehat/data repository
		const
			setTrue = () => setIsLoading(true),
			setFalse = () => {
				setIsLoading(false);
				clearPaginationSelectionGuard();
			},
			onLoad = () => {
				setFalse();
				try {
					if (_.isFunction(refreshSelection)) {
						refreshSelection();
					}
					selectPendingNavigationRecord(); // A second load may be caused by the destination's selector filter.
					if (onGridLoad) {
						onGridLoad(self, getLoadCause());
					}
				} finally {
					setLoadCause(LOAD_CAUSES__UNKNOWN); // reset to unknown for next load
				}
			},
			onPaginationEvent = (eventType) => {
				if (consumePaginationSelectionGuard(eventType)) {
					return;
				}
				const
					currentSelection = _.isFunction(getSelection) ? getSelection() : selection,
					hasUnsavedPhantomSelection = _.some(currentSelection, (selected) => {
						return selected && !selected?.isDestroyed && selected?.isPhantom;
					});
				if (hasUnsavedPhantomSelection) {
					return;
				}
				if (!disableWithSelection && deselectAll) {
					deselectAll();
				}
				if (eventType === 'changePage' && showRowExpander) {
					expandedRowsRef.current = {}; // clear expanded rows
				}
			},
			onChangePageSize = () => {
				if (disableWithSelection || !deselectAll) {
					return;
				}
				onPaginationEvent('changePageSize');
			},
			onChangeFilters = () => {
				if (DEBUG) {
					console.log('onChangeFilters, reload and re-measure');
				}
				if (!Repository.isAutoLoad) {
					reloadGrid(LOAD_CAUSES__FILTERS_CHANGED);
				}
			},
			onChangeSorters = () => {
				if (!Repository.isAutoLoad) {
					reloadGrid(LOAD_CAUSES__SORTERS_CHANGED);
				}
			},
			onChangePage = () => {
				onPaginationEvent('changePage');
			};

		Repository.on('beforeLoad', setTrue);
		Repository.on('load', onLoad);
		Repository.on('changePage', onChangePage);
		Repository.on('changePageSize', onChangePageSize);
		Repository.ons(['changeData', 'change'], forceUpdate);
		Repository.on('changeFilters', onChangeFilters);
		Repository.on('changeSorters', onChangeSorters);

		applySelectorSelected();

		if (DEBUG) {
			console.log(`${getMeasurementPhase()}, useEffect 1 - Repository.resumeEvents()`);
		}
		Repository.resumeEvents();

		if (((Repository.isRemote && !Repository.isLoaded && !Repository.isLoading) || forceLoadOnRender) && !disableLoadOnRender) { // default remote repositories to load on render, optionally force or disable load on render
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, useEffect 1 - Repository.load()`);
			}
			Repository.load();
		}

		return () => {
			Repository.off('beforeLoad', setTrue);
			Repository.off('load', onLoad);
			Repository.off('changePage', onChangePage);
			Repository.off('changePageSize', onChangePageSize);
			Repository.offs(['changeData', 'change'], forceUpdate);
			Repository.off('changeFilters', onChangeFilters);
			Repository.off('changeSorters', onChangeSorters);
		};
	}, [isInited]);

	useEffect(() => {
		if (!Repository || !isReady) {
			return () => {};
		}

		if (DEBUG) {
			console.log(`useEffect 2 - applySelectorSelected()`);
		}
		applySelectorSelected();

	}, [selectorId, selectorSelected]);

	useEffect(() => {
		// trigger row height measurement after render
		if (getMeasurementPhase() === PHASES__MEASURING) {
			// Small delay to ensure elements are fully rendered
			const timer = setTimeout(async () => {
				try {
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, useEffect 3 call measureActualRowHeights()`);
					}
					const averageHeight = await measureActualRowHeights();
					if (DEBUG) {
						console.log(`${getMeasurementPhase()}, useEffect 3 averageHeight=${averageHeight}, call applyMeasuredRowHeight()`);
					}
					applyMeasuredRowHeight(averageHeight);
				} catch (error) {
					if (DEBUG) {
						console.warn('useEffect 3 - error', error);
					}
					// Fallback: use default height estimation
					applyMeasuredRowHeight(null);
				}
			}, 1000);
			return () => clearTimeout(timer);
		}
	}, [getMeasurementPhase(), data]);

	useEffect(() => {
		if (autoAdjustPageSizeToHeight && getMeasurementPhase() !== PHASES__INITIAL) {
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, useEffect 4 setMeasurementPhase(${PHASES__INITIAL})`);
			}
			setMeasurementPhase(PHASES__INITIAL);
			setMeasuredRowHeight(null);
			measuredRowsRef.current = [];
		}
	}, [autoAdjustPageSizeToHeight]);

	useEffect(() => {
		// Reset measurement when rows were first empty then became populated
		const
			currentLength = entities?.length || 0,
			wasEmpty = previousEntitiesLength.current === 0,
			isNowPopulated = currentLength > 0,
			hasPhantomRecord = entities?.some(entity => !entity.isDestroyed && entity?.isPhantom);
			
		// NOTE: The Repository was reloading when a phantom record was added,
		// and this broke the Editor because selection was being reset to zero.
		// This is because adjustPageSizeToHeight calls setPageSize,
		// which calls _onChangePagination, which calls reload.
		// The reloaded repository doesn’t get the new phantom record,
		// so it’s not found, and selection goes to zero.
		// So we skip this adjustment when there is a phantom record.
		
		// Only remeasure the FIRST time rows appear after being empty
		if (!hasPhantomRecord && autoAdjustPageSizeToHeight && wasEmpty && isNowPopulated && !hasRemeasuredAfterRowsAppeared.current) {
			// Rows just appeared for the first time - restart measurement cycle to use actual heights
			if (DEBUG) {
				console.log(`${getMeasurementPhase()}, useEffect 5 - rows appeared for first time, restarting measurement cycle`);
			}
			hasRemeasuredAfterRowsAppeared.current = true;
			
			setMeasurementPhase(PHASES__INITIAL);
			setMeasuredRowHeight(null);
			measuredRowsRef.current = [];
			
			// Trigger remeasurement with force flag since actual rows are now available
			if (lastMeasuredContainerHeight > 0) {
				adjustPageSizeToHeight(lastMeasuredContainerHeight, true);
			}
		}
		
		previousEntitiesLength.current = currentLength;
	}, [entities?.length, autoAdjustPageSizeToHeight]);

	
	// Memoize footer toolbar items to avoid unnecessary re-renders, but only if they don't have dynamic properties
	const
		hasDynamicFooterToolbarItems = useMemo(() => _.some(additionalToolbarButtons, (config) => {
			return _.isFunction(config.getIsButtonDisabled) || _.isFunction(config.getText);
		}), [additionalToolbarButtons]),
		memoizedFooterToolbarItemComponents = useMemo(() => getFooterToolbarItems(), [Repository?.hash, additionalToolbarButtons, isReorderMode]),
		footerToolbarItemComponents = hasDynamicFooterToolbarItems ? getFooterToolbarItems() : memoizedFooterToolbarItemComponents;

	if (canUser && !canUser('view')) {
		return <Unauthorized />;
	}

	if (self) {
		self.ref = containerRef;
		self.gridRef = gridRef;
		self.reloadGrid = reloadGrid;
	}

	isAddingRaw.current = isAdding;

	if (!isInited) {
		// first time through, render a placeholder so we can get container dimensions
		return <VStackNative
					onLayout={(e) => {
						const hasPhantomRecord = entities?.some(entity => entity?.isPhantom);
						if (!hasPhantomRecord) {
							// NOTE: The Repository was reloading when a phantom record was added,
							// and this broke the Editor because selection was being reset to zero.
							// This is because adjustPageSizeToHeight calls setPageSize,
							// which calls _onChangePagination, which calls reload.
							// The reloaded repository doesn’t get the new phantom record,
							// so it’s not found, and selection goes to zero.
							// So we skip this adjustment when there is a phantom record.

							if (DEBUG) {
								console.log(`${getMeasurementPhase()}, placeholder onLayout, call adjustPageSizeToHeight()`);
							}
							const containerHeight = e.nativeEvent.layout.height;
							adjustPageSizeToHeight(containerHeight);
							if (DEBUG) {
								console.log(`${getMeasurementPhase()}, placeholder onLayout, call setIsInited(true)`);
							}
						}
						setIsInited(true);
					}}
					className="w-full flex-1"
				/>;
	}
	if (!isReady) {
		// second time through, render nothing, as we are still setting up the Repository
		return null;
	}

	// Actual data to show in the grid
	let rowData = [...entities]; // don't use the original array, make a new one so alterations to it are temporary
	if (showHeaders) {
		rowData.unshift({ id: 'headerRow' });
	}
	if (inlineEditor) {
		rowData.push({ id: 'editor' }); // make editor the last row so it can scroll with all other rows
	}
	const initialNumToRender = rowData?.length || 10;

	// headers & footers
	let listFooterComponent = null;
	if (!disableBottomToolbar) {
		if (Repository && bottomToolbar === 'pagination' && !disablePagination && Repository.isPaginated) {
			let disablePageSize = autoAdjustPageSizeToHeight; // component setting
			if (!_.isNil(UiGlobals.autoAdjustPageSizeToHeight) && !UiGlobals.autoAdjustPageSizeToHeight) { // global setting
				disablePageSize = false;
			}
			let showMoreOnly = false;
			if (UiGlobals.paginationIsShowMoreOnly) { // global setting
				showMoreOnly = true;
			}
			listFooterComponent = <PaginationToolbar
										ref={footerToolbarRef}
										Repository={Repository}
										self={self}
										toolbarItems={footerToolbarItemComponents}
										disablePageSize={disablePageSize}
										showMoreOnly={showMoreOnly}
										{..._paginationToolbarProps}
									/>;
		} else if (footerToolbarItemComponents.length) {
			listFooterComponent = <Toolbar
										ref={footerToolbarRef}
									>
										<ReloadButton Repository={Repository} self={self} />
										{footerToolbarItemComponents}
									</Toolbar>;
		}
	}

	let grid = <FlatList
					{...testProps('flatlist')}
					ref={gridRef}
					scrollEnabled={CURRENT_MODE === UI_MODE_WEB}
					nestedScrollEnabled={true}
					contentContainerStyle={{
						overflow: 'auto',
						height: '100%',
					}}
					refreshing={isLoading}
					onRefresh={pullToRefresh ? onRefresh : null}
					progressViewOffset={100}
					data={rowData}
					keyExtractor={(item) => {
						let id;
						if (item.id) {
							id = item.id;
						} else if (fields) {
							id = item[idIx];
						}
						return String(id);
					}}
					initialNumToRender={initialNumToRender}
					initialScrollIndex={0}
					renderItem={renderRow}
					className="bg-grey-100"
					{...flatListProps}
				/>;
	
	if (CURRENT_MODE === UI_MODE_WEB) {
		// fix scrolling bug on nested FlatLists (inner one would not scroll without this)
		grid = <ScrollView
					horizontal={false}
					className="ScrollView overflow-auto"
					contentContainerStyle={{
						height: '100%',
					}}
				>{grid}</ScrollView>;
	} else
	if (CURRENT_MODE === UI_MODE_NATIVE) {
		grid = <ScrollView className="flex-1 w-full">{grid}</ScrollView>
	}

	// placeholders in case no entities yet
	if (!entities?.length) {
		if (Repository?.isLoading) {
			grid = <Loading isScreen={true} />;
		} else {
			grid = <NoRecordsFound 
						text={noneFoundText}
						onRefresh={() => {
							onRefresh(LOAD_CAUSES__EMPTY_STATE_REFRESH);
						}}
					/>;
		}
	}

	let gridContainerBorderClassName = '';
	if (isReorderMode) {
		gridContainerBorderClassName += ' ' + styles.GRID_REORDER_BORDER_WIDTH;
		gridContainerBorderClassName += ' ' + styles.GRID_REORDER_BORDER_COLOR;
		gridContainerBorderClassName += ' ' + styles.GRID_REORDER_BORDER_STYLE;
	} else if (isLoading) {
		gridContainerBorderClassName += ' border-t-4';
		gridContainerBorderClassName += ' border-t-[#f00]';
	} else {
		gridContainerBorderClassName += ' border-t-0';
	}
	
	const style = props.style || {};
	style.backgroundColor = bg;
	if (!hasHeight(props) && !hasWidth(props) && !hasFlex(props)) {
		style.flex = 1;
	}
	const className = clsx(
		'Grid-VStackNative',
		'w-full',
		'border',
		'border-grey-300',
		'focus:outline-none', // hide the focus outline
		'focus-visible:outline-none',
		props.className,
	);

	if (isDisabled) {
		grid = <Mask />;
	} else {
		grid = <VStackNative
						{...testProps(self)}
						ref={containerRef}
						tabIndex={0}
						onKeyDown={onGridKeyDown}
						onLayout={(e) => {
							const containerHeight = e.nativeEvent.layout.height;
							debouncedAdjustPageSizeToHeight(containerHeight);
							
							if (onLayout) {
								onLayout(e);
							}
						}}
						className={className}
						style={style}
					>
						{topToolbar &&
							<VStack ref={topToolbarRef}>
								{topToolbar}
							</VStack>}

						<VStack
							ref={gridContainerRef}
							onClick={() => {
								if (!isReorderMode && !isInlineEditorShown && deselectAll) {
									deselectAll();
								}
							}}
							className={clsx(
								'gridContainer',
								'w-full',
								// 'h-full',
								'flex-1',
								'min-h-[40px]',
								'relative', // Enable positioning for overlay
								gridContainerBorderClassName,
							)}
						>
							{grid}
							{/* Load overlay during initial phase to prevent visual flashing * /
							autoAdjustPageSizeToHeight && getMeasurementPhase() === PHASES__INITIAL && 
								<VStack className="absolute inset-0 z-10 bg-white">
									<Loading />
								</VStack>*/}
						</VStack>

						{listFooterComponent}

					</VStackNative>;
	}

	if (isDropTarget) {
		grid = <VStackNative
					{...testProps('dropTarget')}
					ref={dropTargetRef}
					className={clsx(
						'Grid-dropTarget',
						'h-full',
						'w-full',
						'border-[#0ff]',
						canDrop && isOver ? 'border-[4px]' : 'border-[0px]',
					)}
				>{grid}</VStackNative>
	}
	return grid;
}

// This HOC provides a default view-only windowed editor if no Editor is provided and a model is specified.
function withDefaultViewOnlyWindowedEditor(WrappedComponent) {
	return forwardRef((props, ref) => {
		let Editor = props.Editor;
		if (!Editor && props.model) {
			try {
				Editor = getComponentFromType(props.model + 'EditorWindow');
			} catch(err) {
				// No default editor window registered for this model.
			}
		}

		const hasEditor = !!Editor;

		return <WrappedComponent
					{...props}
					Editor={Editor}
					canEditorViewOnly={hasEditor ? true : props.canEditorViewOnly}
					disableAdd={hasEditor ? true : props.disableAdd}
					disableEdit={hasEditor ? true : props.disableEdit}
					disableDelete={hasEditor ? true : props.disableDelete}
					disableDuplicate={hasEditor ? true : props.disableDuplicate}
					disableView={!hasEditor ? true : props.disableView}
					ref={ref}
				/>;
	});
}

export const Grid = withComponent(
						withAlert(
							withEvents(
								withData(
									withPermissions(
										withDropTarget(
											withMultiSelection(
												withSelection(
													withDefaultViewOnlyWindowedEditor(
														withWindowedEditor(
															withFilters(
																withPresetButtons(
																	withContextMenu(
																		GridComponent
																	)
																),
																true // isGrid
															)
														)
													)
												)
											)
										)
									)
								)
							)
						)
					);

export const SideGridEditor = withComponent(
									withAlert(
										withEvents(
											withData(
												withPermissions(
													withDropTarget(
														withMultiSelection(
															withSelection(
																withSideEditor(
																	withFilters(
																		withPresetButtons(
																			withContextMenu(
																				GridComponent
																			)
																		),
																		true // isGrid
																	)
																)
															)
														)
													)
												)
											)
										)
									)
								);

export const WindowedGridEditor = withComponent(
									withAlert(
										withEvents(
											withData(
												withPermissions(
													withDropTarget(
														withMultiSelection(
															withSelection(
																withWindowedEditor(
																	withFilters(
																		withPresetButtons(
																			withContextMenu(
																				GridComponent
																			),
																			true // isGrid
																		)
																	)
																)
															)
														)
													)
												)
											)
										)
									)
								);

export const InlineGridEditor = withComponent(
									withAlert(
										withEvents(
											withData(
												withPermissions(
													withDropTarget(
														withMultiSelection(
															withSelection(
																withInlineEditor(
																	withFilters(
																		withPresetButtons(
																			withContextMenu(
																				GridComponent
																			)
																		),
																		true // isGrid
																	)
																)
															)
														)
													)
												)
											)
										)
									)
								);

// export const InlineSideGridEditor = withComponent(
// 									withAlert(
// 										withEvents(
// 											withData(
// 												withPermissions(
// 													withDropTarget(
// 														withMultiSelection(
// 															withSelection(
// 																withInlineSideEditor(
// 																	withFilters(
// 																		withPresetButtons(
// 																			withContextMenu(
// 																				GridComponent
// 																			)
// 																		),
// 																		true // isGrid
// 																	)
// 																)
// 															)
// 														)
// 													)
// 												)
// 											)
// 										)
// 									)
// 								);

export default Grid;
