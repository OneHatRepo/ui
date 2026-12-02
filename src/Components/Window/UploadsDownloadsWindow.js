/**
 * COPYRIGHT NOTICE
 * This file is categorized as "Custom Source Code"
 * and is subject to the terms and conditions defined in the
 * "LICENSE.txt" file, which is part of this source code package.
 */
import { useState, } from 'react';
import clsx from 'clsx';
import {
	DOWNLOAD_MODES__GRID,
	DOWNLOAD_MODES__BATCH,
	DOWNLOAD_MODES__TEMPLATE,
} from '../../Constants/DownloadModes.js';
import Panel from '../Panel/Panel.js';
import Form from '../Form/Form.js';
import useAdjustedWindowSize from '../../Hooks/useAdjustedWindowSize.js';
import downloadGrid from '../../Functions/downloadGrid.js';
import withAlert from '../Hoc/withAlert.js';
import withComponent from '../Hoc/withComponent.js';
import Download from '../Icons/Download';
import Excel from '../Icons/Excel';
import Upload from '../Icons/Upload';
import _ from 'lodash';

function UploadsDownloadsWindow(props) {
	const {
			Repository,
			columnsConfig = [],
			uploadHeaders,
			downloadHeaders,
			uploadParams = {},
			downloadParams = {},
			onUpload,

			// withComponent
			self,

			// withAlert
			alert,
			showInfo,
		} = props,
		[importFile, setImportFile] = useState(null),
		[width, height] = useAdjustedWindowSize(400, 550),
		onDownload = (mode) => {
			return downloadGrid({
				Repository,
				columnsConfig,
				downloadParams,
				downloadHeaders,
				mode,
			});
		},
		onUploadLocal = async () => {
			const
				url = Repository.api.baseURL + Repository.name + '/uploadBatch',
				result = await Repository._send('POST', url, { importFile, ...uploadParams, }, uploadHeaders)
										.catch(error => {
											if (Repository.debugMode) {
												console.log(url + ' error', error);
												console.log('response:', error.response);
											}
										});
			if (Repository.debugMode) {
				console.log('Result ' + url, result);
			}
			const
				parsed = JSON.parse(result.data),
				{
					data,
					success,
					message,
				} = parsed;
			if (!success) {
				const msgElements = ['Could not upload.'];
				if (message === 'Errors') {
					// assemble the errors from the upload
					_.each(data, (obj) => {
						// {
						// 	"2": "ID does not exist."
						// }
						const line = Object.entries(obj)
											.map(([key, value]) => `Line ${key}: ${value}`)
											.join("\n");
						msgElements.push(line);
					});
				}
				alert(msgElements.join("\n"));
			} else {
				setImportFile(null);
				self.formSetValue('file', null);
				showInfo('Upload successful.');
				if (onUpload) {
					onUpload();
				}
			}
		};

		const
			buttonProps = {
				isEditable: false, // needed for Form
			},
			items = [
				{
					type: 'DisplayField',
					text: "Get the current grid's contents as an Excel file.",
				},
				{
					type: 'Button',
					text: 'Get as Excel',
					icon: Excel,
					_icon: {
						size: 'md',
					},
					onPress: () => onDownload(DOWNLOAD_MODES__GRID),
					className: 'mb-5',
					...buttonProps,
				},
				{
					type: 'DisplayField',
					text: "Batch download the current grid's records,\n"
						+ 'so they can be edited and re-uploaded.',
				},
				{
					type: 'Button',
					text: 'Batch Download',
					icon: Excel,
					_icon: {
						size: 'md',
					},
					onPress: () => onDownload(DOWNLOAD_MODES__BATCH),
					className: 'mb-5',
					...buttonProps,
				},
				{
					type: 'DisplayField',
					text: 'Batch upload an Excel file to upload to the current grid.',
				},
				{
					type: 'File',
					name: 'file',
					onChangeValue: setImportFile,
					accept: '.xlsx',
					tooltip: 'Select an Excel file to upload.',
				},
				{
					type: 'Row',
					className: 'mt-2',
					items: [
						{
							type: 'Button',
							text: 'Batch Upload',
							icon: Upload,
							_icon: {
								size: 'md',
							},
							isDisabled: !importFile,
							onPress: onUploadLocal,
							...buttonProps,
						},
						{
							type: 'Button',
							text: 'Get Template',
							icon: Download,
							onPress: () => onDownload(DOWNLOAD_MODES__TEMPLATE),
							tooltip: 'Download the template Excel file.',
							...buttonProps,
						},

					],
				},
			];
	
	return <Panel
				{...props}
				parent={self}
				reference="UploadsDownloadsWindow"
				isCollapsible={false}
				title="Uploads & Downloads"
				className={clsx(
					'flex-none',
					'bg-white',
					'shadow-lg',
				)}
				style={{
					height,
					width,
				}}
			>
				<Form
					{...props}
					parent={self}
					reference="form"
					hideResetButton={true}
					items={[
						{
							"type": "Column",
							"flex": 1,
							"defaults": {},
							"items": items,
						},
					]}
				/>
			</Panel>;
}

export default withComponent(withAlert(UploadsDownloadsWindow));