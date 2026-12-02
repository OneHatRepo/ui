import { forwardRef, useState, useEffect, } from 'react';
import {
	ADD,
	EDIT,
	DELETE,
	VIEW,
	COPY,
	DUPLICATE,
	PRINT,
	UPLOAD_DOWNLOAD,
	DOWNLOAD,
	LINK,
	UNLINK,
} from '../../Constants/Commands.js';
import {
	DOWNLOAD_MODES__GRID,
} from '../../Constants/DownloadModes.js';
import downloadGrid from '../../Functions/downloadGrid.js';
import Inflector from 'inflector-js';
import Clipboard from '../Icons/Clipboard.js';
import Duplicate from '../Icons/Duplicate.js';
import Edit from '../Icons/Edit.js';
import Eye from '../Icons/Eye.js';
import Trash from '../Icons/Trash.js';
import Plus from '../Icons/Plus.js';
import Link from '../Icons/Link.js';
import Unlink from '../Icons/Unlink.js';
import Print from '../Icons/Print.js';
import UploadDownload from '../Icons/UploadDownload.js';
import Download from '../Icons/Download.js';
import inArray from '../../Functions/inArray.js';
import { withInjectedHocProps } from '../../Functions/internalHocProps.js';
import UploadsDownloadsWindow from '../Window/UploadsDownloadsWindow.js';
import _ from 'lodash';

const WITH_PRESET_BUTTONS_MARKER = Symbol.for('alreadyHasWithPresetButtons');

// Note: A 'present button' will create both a context menu item 
// and a toolbar button that match in text label, icon, and handler.

const presetButtons = [
	ADD,
	EDIT,
	DELETE,
	VIEW,
	COPY,
	DUPLICATE,
	// PRINT,
	UPLOAD_DOWNLOAD,
];

export default function withPresetButtons(WrappedComponent) {
	if (WrappedComponent?.[WITH_PRESET_BUTTONS_MARKER]) {
		return WrappedComponent;
	}

	const ComponentWithPresetButtons = forwardRef((props, ref) => {

		if (props.disablePresetButtons) {
			// bypass everything
			return <WrappedComponent {...props} ref={ref} />;
		}

		const {
				// for local use
				contextMenuItems = [],
				additionalToolbarButtons = [],
				useUploadDownload = false,
				useDownload = false,
				uploadHeaders,
				uploadParams,
				onUpload,
				downloadHeaders,
				downloadParams,
				onChangeColumnsConfig,
				...propsToPass
			} = props,
			{
				// extract and pass down
				isEditor = false,
				isTree = false, // from withWindowedEditor or withSideEditor in Tree
				canDeleteRootNode = false,
				isSideEditor = false,
				canEditorViewOnly = false,
				canRecordBeAdded, // fn(selection) returns bool on if the current record(s) can be added
				canRecordBeEdited, // fn(selection) returns bool on if the current record(s) can be edited
				canRecordBeDeleted, // fn(selection) returns bool on if the current record(s) can be deleted
				canRecordBeDuplicated, // fn(selection) returns bool on if the current record(s) can be duplicated
				disableAdd = !isEditor,
				disableEdit = !isEditor,
				disableDelete = !isEditor,
				enableMultiDelete = false,
				disableView = isTree,
				disableCopy = isTree,
				disableDuplicate = !isEditor,
				disablePrint = isTree,
				protectedValues, // records with these values cannot be edited or deleted
				addDisplayMsg,
				editDisplayMsg,
				deleteDisplayMsg,
				viewDisplayMsg,
				copyDisplayMsg,
				duplicateDisplayMsg,
				linkDisplayMsg,
				unlinkDisplayMsg,

				// withAlert
				showInfo,

				// withModal
				showModal,
				hideModal,

				// withComponent
				self,

				// withData
				model,
				Repository,

				// withPermissions
				canUser,

				// withEditor
				userCanEdit = true, // not permissions, but capability
				userCanView = true,
				onAdd,
				onEdit,
				onDelete,
				onView,
				onDuplicate,
				onLink,
				onUnlink,
				crudJoinedRecordDirectly = false,
				joinModel,
				joinPermissionsModel,

				// withSelection
				selection,

				// parent container
				selectorId,
				selectorSelected,
			} = props,
			[isReady, setIsReady] = useState(false),
			[localContextMenuItems, setLocalContextMenuItems] = useState([]),
			[localAdditionalToolbarButtons, setLocalAdditionalToolbarButtons] = useState([]),
			[localColumnsConfig, setLocalColumnsConfig] = useState([]),
			onChangeColumnsConfigDecorator = (columnsConfig) => {
				setLocalColumnsConfig(columnsConfig);
				if (onChangeColumnsConfig) {
					onChangeColumnsConfig(columnsConfig);
				}
			},
			isTypeDisabledCompletely = (type) => {
				let isDisabled = false;
				switch(type) {
					case ADD:
						if (disableAdd || canEditorViewOnly) {
							isDisabled = true;
						} else if (canUser && !canUser(ADD)) { // check Permissions
							isDisabled = true;
						}
						break;
					case LINK:
						if (!crudJoinedRecordDirectly || !joinModel || disableAdd || canEditorViewOnly) {
							isDisabled = true;
						} else if (canUser && !canUser(ADD, joinPermissionsModel || joinModel)) {
							isDisabled = true;
						}
						break;
					case EDIT:
						if (disableEdit || canEditorViewOnly || isSideEditor) {
							isDisabled = true;
						} else if (canUser && !canUser(EDIT)) { // check Permissions
							isDisabled = true;
						}
						break;
					case DELETE:
						if (disableDelete || canEditorViewOnly) {
							isDisabled = true;
						} else if (canUser && !canUser(DELETE)) { // check Permissions
							isDisabled = true;
						}
						break;
					case UNLINK:
						if (!crudJoinedRecordDirectly || !joinModel || disableDelete || canEditorViewOnly) {
							isDisabled = true;
						} else if (canUser && !canUser(DELETE, joinPermissionsModel || joinModel)) {
							isDisabled = true;
						}
						break;
					case VIEW:
						if (disableView || isSideEditor) {
							isDisabled = true;
						} else if (canUser && !canUser(VIEW)) { // check Permissions
							isDisabled = true;
						}
						break;
					case COPY:
						if (disableCopy) {
							isDisabled = true;
						} else if (canUser && !canUser(COPY)) { // check Permissions
							isDisabled = true;
						}
						break;
					case DUPLICATE:
						if (disableDuplicate || canEditorViewOnly) {
							isDisabled = true;
						} else if (canUser && !canUser(DUPLICATE)) { // check Permissions
							isDisabled = true;
						}
						break;
					case PRINT:
						if (disablePrint) {
							isDisabled = true;
						} else if (canUser && !canUser(PRINT)) { // check Permissions
							isDisabled = true;
						}
						break;
					case UPLOAD_DOWNLOAD:
						if (!useUploadDownload) {
							isDisabled = true;
						} else {
							if (canUser) {
								const
									userCanUploadDownload = canUser(UPLOAD_DOWNLOAD),
									userCanDownload = canUser(DOWNLOAD); // still show it if user can only download. Actual UploadDownloadWindow will hide upload functionality
								if (!userCanUploadDownload && !userCanDownload) {
									isDisabled = true;
								}
							}
						}
						break;
					default:
				}
				return isDisabled;
			},
			isNoSelectorSelected = () => {
				return selectorId && !selectorSelected;
			},
			isEmptySelection = () => {
				return _.isEmpty(selection);
			},
			isMultiSelection = () => {
				return _.isArray(selection) && selection.length > 1;
			},
			isProtectedValue = () => {
				if (!protectedValues) {
					return false;
				}
				const value = selection[0]?.id;
				if (_.isNil(value)) {
					return false;
				}
				return inArray(value, protectedValues);
			},
			getPresetButtonProps = (type) => {
				let key,
					text,
					handler,
					icon = null,
					isDisabled = false,
					safeSelection = _.filter(selection, (item) => !item.isDestroyed);
				switch(type) {
					case ADD:
						if (!onAdd) {
							throw Error('withPresetButtons: onAdd is required for ADD preset button');
						}
						key = 'addBtn';
						if (addDisplayMsg) {
							text = addDisplayMsg;
						} else {
							text = 'Add';
							if (model) {
								let inflected = Inflector.singularize(model); // can only add one at a time
								inflected = Inflector.camel2words(Inflector.humanize(Inflector.underscore(inflected))); // Separate with spaces, capitalize each word
								text += ' ' + inflected;
							}
						}
						handler = (parent, e) => {
							onAdd();
						};
						icon = Plus;
						if (isNoSelectorSelected() ||
							(canRecordBeAdded && !canRecordBeAdded(safeSelection)) ||
							(isTree && isEmptySelection())
						) {
							isDisabled = true;
						}
						break;
					case LINK:
						key = 'linkBtn';
						if (linkDisplayMsg) {
							text = linkDisplayMsg;
						} else {
							text = 'Link Existing';
							if (model) {
								let inflected = Inflector.singularize(model); // can only add one at a time
								inflected = Inflector.camel2words(Inflector.humanize(Inflector.underscore(inflected))); // Separate with spaces, capitalize each word
								text += ' ' + inflected;
							}
						}
						handler = () => {
							onLink();
						};
						icon = Link;
						if (!onLink ||
							disableAdd ||
							isNoSelectorSelected() ||
							(canRecordBeAdded && !canRecordBeAdded(safeSelection)) ||
							(isTree && isEmptySelection())
						) {
							isDisabled = true;
						}
						break;
					case EDIT:
						key = 'editBtn';
						if (editDisplayMsg) {
							text = editDisplayMsg;
						} else {
							text = 'Edit';
							if (model) {
								let inflected = model;
								if (safeSelection.length <= 1) {
									inflected = Inflector.singularize(inflected);
								} else {
									inflected = Inflector.pluralize(inflected);
								}
								inflected = Inflector.camel2words(Inflector.humanize(Inflector.underscore(inflected))); // Separate with spaces, capitalize each word
								text += ' ' + inflected;
							}
						}
						handler = (parent, e) => {
							if (onEdit) {
								onEdit();
							}
						};
						icon = Edit;
						if (!onEdit ||
							isNoSelectorSelected() ||
							isEmptySelection() ||
							isMultiSelection() ||
							isProtectedValue() ||
							(canRecordBeEdited && !canRecordBeEdited(safeSelection))
						) {
							isDisabled = true;
						}
						break;
					case DELETE:
						key = 'deleteBtn';
						if (deleteDisplayMsg) {
							text = deleteDisplayMsg;
						} else {
							text = 'Delete';
							if (model) {
								let inflected = model;
								if (safeSelection.length <= 1) {
									inflected = Inflector.singularize(inflected);
								} else {
									inflected = Inflector.pluralize(inflected);
								}
								inflected = Inflector.camel2words(Inflector.humanize(Inflector.underscore(inflected))); // Separate with spaces, capitalize each word
								text += ' ' + inflected;
							}
						}
						handler = (parent, e) => {
							if (onDelete) {
								onDelete();
							}
						};
						icon = Trash;
						if (!onDelete ||
							isNoSelectorSelected() ||
							isEmptySelection() ||
							(isMultiSelection() && (!enableMultiDelete || isTree)) ||
							isProtectedValue() ||
							(canRecordBeDeleted && !canRecordBeDeleted(safeSelection))
						) {
							isDisabled = true;
						}
						if (isTree) {
							const isRootNode = !!_.find(safeSelection, { isRoot: true, });
							if (isRootNode && !canDeleteRootNode) {
								isDisabled = true;
							}
						}
						break;
					case UNLINK:
						key = 'unlinkBtn';
						text = unlinkDisplayMsg || 'Unlink';
						handler = () => {
							if (onUnlink) {
								onUnlink();
							}
						};
						icon = Unlink;
						if (!onUnlink ||
							isNoSelectorSelected() ||
							isEmptySelection() ||
							(isMultiSelection() && (!enableMultiDelete || isTree)) ||
							disableDelete ||
							(canRecordBeDeleted && !canRecordBeDeleted(safeSelection))
						) {
							isDisabled = true;
						}
						break;
					case VIEW:
						key = 'viewBtn';
						if (viewDisplayMsg) {
							text = viewDisplayMsg;
						} else {
							text = 'View';
						}
						handler = (parent, e) => {
							if (onView) {
								onView();
							}
						};
						icon = Eye;
						isDisabled = !onView || !safeSelection.length || safeSelection.length !== 1;
						if (isNoSelectorSelected() ||
							isEmptySelection() ||
							isMultiSelection()
						) {
							isDisabled = true;
						}
						break;
					case COPY:
						key = 'copyBtn';
						if (copyDisplayMsg) {
							text = copyDisplayMsg;
						} else {
							text = 'Copy to Clipboard';
						}
						handler = (parent, e) => {
							if (onCopyToClipboard) {
								onCopyToClipboard();
							}
						};
						icon = Clipboard;
						isDisabled = !onCopyToClipboard || !safeSelection.length;
						if (isNoSelectorSelected() ||
							isEmptySelection()
						) {
							isDisabled = true;
						}
						break;
					case DUPLICATE:
						key = 'duplicateBtn';
						if (duplicateDisplayMsg) {
							text = duplicateDisplayMsg;
						} else {
							text = 'Duplicate';
							if (model) {
								let inflected = Inflector.singularize(model); // can only duplicate one at a time
								inflected = Inflector.camel2words(Inflector.humanize(Inflector.underscore(inflected))); // Separate with spaces, capitalize each word
								text += ' ' + inflected;
							}
						}
						handler = (parent, e) => {
							if (onDuplicate) {
								onDuplicate();
							}
						};
						icon = Duplicate;
						isDisabled = !onDuplicate || !safeSelection.length || safeSelection.length !== 1;
						if (isNoSelectorSelected() ||
							isEmptySelection() ||
							isMultiSelection() ||
							(canRecordBeDuplicated && !canRecordBeDuplicated(safeSelection))
						) {
							isDisabled = true;
						}
						break;
					// case PRINT:
					// 	text = 'Print';
					// 	handler = onPrint;
					// 	icon = Print;
					// 	break;
					case UPLOAD_DOWNLOAD:
						key = 'uploadDownloadBtn';
						text = 'Upload/Download';
						let isDownloadOnly = false;
						if (canUser) {
							const
								userCanUploadDownload = canUser(UPLOAD_DOWNLOAD),
								userCanDownload = canUser(DOWNLOAD);
							if (!userCanUploadDownload && userCanDownload) {
								text = 'Download Grid Contents';
								isDownloadOnly = true;
							}
						}
						handler = (parent, e) => {
							if (isDownloadOnly) {
								if (onDownload) {
									onDownload();
								}
							} else {
								if (onUploadDownload) {
									onUploadDownload();
								}
							}
						};
						icon = isDownloadOnly ? Download : UploadDownload;
						if (!onUploadDownload && !onDownload) {
							isDisabled = true;
						}
						break;
					default:
				}
				return {
					key,
					text,
					handler,
					icon,
					isDisabled,
					parent: self,
					reference: key,
				};
			},
			generatePresetButtons = () => {
				const
					localContextMenuItems = [],
					localAdditionalToolbarButtons = [],
					types = [...presetButtons];
				if (crudJoinedRecordDirectly) {
					const addIx = types.indexOf(ADD);
					if (addIx >= 0) {
						types.splice(addIx, 0, LINK);
					}
					const deleteIx = types.indexOf(DELETE);
					if (deleteIx >= 0) {
						types.splice(deleteIx, 1, UNLINK);
					}
				}
				
				_.each(types, (type) => {
					if (isTypeDisabledCompletely(type)) { // i.e. not just temporarily disabled because of selection
						return;
					}
					if ((!userCanEdit && inArray(type, [ADD, EDIT, DELETE, DUPLICATE, LINK, UNLINK,])) ||
						(!userCanView && type === VIEW)) {
						return;
					}
	
					const config = getPresetButtonProps(type);
	
					localContextMenuItems.push(config);
					localAdditionalToolbarButtons.push(config);
				});
	
				setLocalContextMenuItems(localContextMenuItems);
				setLocalAdditionalToolbarButtons(localAdditionalToolbarButtons);
			},
			onCopyToClipboard = () => {
				// Get text of all selected rows
				let text;
				if (selection.length) {
					const
						headerText = _.map(localColumnsConfig, (config) => config.header).join("\t"),
						rowTexts = _.map(selection, (entity) => {
							const values = [];
							_.each(localColumnsConfig, (config) => {
								values.push(entity[config.fieldName]);
							});
							return values.join("\t");
						});
					text = [headerText, ...rowTexts].join("\n");
				} else {
					text = 'Nothing selected to copy!';
				}
	
				// Send it to clipboard
				navigator?.clipboard.writeText(text);
				if (showInfo) {
					showInfo('Copied to clipboard!');
				}
			},
			getColumnsConfigForDownload = () => {
				const activeColumnsConfig = localColumnsConfig.length ? localColumnsConfig : props.columnsConfig;
				return _.filter(activeColumnsConfig, (config) => !config.isHidden);
			},
			onUploadDownload = () => {
				const onUploadDecorator = async () => {
					if (onUpload) {
						await onUpload();
					}
					if (Repository && !Repository.isDestroyed) {
						if (Repository.loadRootNodes) {
							await Repository.loadRootNodes(1);
						} else {
							await Repository.reload();
						}
					}
				};
				showModal({
					body: <UploadsDownloadsWindow
								reference="uploadsDownloads"
								onClose={hideModal}
								Repository={Repository}
								columnsConfig={getColumnsConfigForDownload()}
								uploadHeaders={uploadHeaders}
								uploadParams={uploadParams}
								onUpload={onUploadDecorator}
								downloadHeaders={downloadHeaders}
								downloadParams={downloadParams}
							/>,
					onCancel: hideModal,
				});
			},
			onDownload = () => {
				// just do the download immediately
				downloadGrid({
					Repository,
					columnsConfig: getColumnsConfigForDownload(),
					downloadParams,
					downloadHeaders,
					mode: DOWNLOAD_MODES__GRID,
				});
			};
			// onPrint = () => {
			// 	debugger;
			// };

		useEffect(() => {
			generatePresetButtons();
			if (!isReady) {
				setIsReady(true);
			}
		}, [selection, selectorSelected, localColumnsConfig]);

		if (!isReady) {
			return null;
		}

		return <WrappedComponent
					{...withInjectedHocProps(propsToPass, {
						contextMenuItems: [
							...localContextMenuItems,
							...contextMenuItems,
						],
						additionalToolbarButtons: [
							...localAdditionalToolbarButtons,
							...additionalToolbarButtons,
						],
						onChangeColumnsConfig: onChangeColumnsConfigDecorator,
					})}
					ref={ref}
				/>;
	});

	ComponentWithPresetButtons[WITH_PRESET_BUTTONS_MARKER] = true;
	return ComponentWithPresetButtons;
}