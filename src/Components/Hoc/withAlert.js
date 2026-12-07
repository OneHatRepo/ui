import { forwardRef, } from 'react';
import {
	Box,
	HStack,
	Icon,
	Text,
} from '@onehat-gluestack';
import clsx from 'clsx';
import withModal from './withModal.js';
import CircleInfo from '../Icons/CircleInfo.js';
import CircleQuestion from '../Icons/CircleQuestion.js';
import TriangleExclamation from '../Icons/TriangleExclamation.js';
import { withInjectedHocProps } from '../../Functions/internalHocProps.js';
import _ from 'lodash';

const WITH_ALERT_MARKER = Symbol.for('alreadyHasWithAlert');

// This HOC enables easy usage of alert dialogs in the wrapped component.
// It can be used for simple alerts, info boxes, confirmations, and 
// custom dialogs.

function withAlert(WrappedComponent) {
	if (WrappedComponent?.[WITH_ALERT_MARKER]) {
		return WrappedComponent;
	}

	const ComponentWithAlert = forwardRef((props, ref) => {
		const {
				disableWithAlert = false,
				...incomingProps
			} = props;

		if (disableWithAlert) {
			return <WrappedComponent {...incomingProps} ref={ref} />;
		}

		const {
				showModal,
				hideModal,
			} = incomingProps,
			getBody = (args) => {
				const {
					icon = TriangleExclamation,
					message,
					textColor = 'text-black',
					fillColor = 'fill-black',
				} = args;
				return <HStack className="withAlert-HStack w-full max-h-[65vh]">
							<Box className={clsx(
								'withAlert-Box1',
								'w-[100px]',
								'flex',
								'items-end',
								'justify-center',
								'pr-3',
							)}>
								<Icon
									as={icon}
									className={clsx(
										'withAlert-Icon',
										'h-[40px]',
										'w-[40px]',
										fillColor,
									)}
								/>
							</Box>
							<Box className={clsx(
								'withAlert-Box2',
								'flex',
								'flex-1',
								'items-start',
								'justify-center',
								'p-4',
								'overflow-y-auto',
							)}>
								<Text className={clsx(
									'withAlert-Text',
									textColor,
									'text-[18px]',
									'mr-2',
									'min-w-0',
									'break-words',
									'whitespace-normal',
									'overflow-wrap-anywhere',
								)}>{message}</Text>
							</Box>
						</HStack>;
			},
			onAlert = (arg1, onOk, includeCancel = false, canClose = true) => {
				let title = 'Alert',
					message,
					buttons,
					suppressOnOk = false,
					h = null,
					w = 400;
				
				if (_.isString(arg1)) {
					// simple alert
					message = arg1;
				} else if (_.isPlainObject(arg1)) {
					// custom
					if (arg1.hasOwnProperty('title')) {
						title = arg1.title;
					}
					message = arg1.message;
					if (arg1.hasOwnProperty('buttons')) {
						buttons = arg1.buttons;
					}
					if (arg1.hasOwnProperty('onOk')) {
						onOk = arg1.onOk;
					}
					if (arg1.hasOwnProperty('includeCancel')) {
						includeCancel = arg1.includeCancel;
					}
					if (arg1.hasOwnProperty('canClose')) {
						canClose = arg1.canClose;
					}
					if (arg1.hasOwnProperty('suppressOnOk')) {
						suppressOnOk = arg1.suppressOnOk;
					}
					if (arg1.hasOwnProperty('h')) {
						h = arg1.h;
					}
					if (arg1.hasOwnProperty('w')) {
						w = arg1.w;
					}
				}
				let modalId;
				modalId = showModal({
					testID: 'AlertModal',
					title,
					body: getBody({
						icon: TriangleExclamation,
						message,
						fillColor: 'fill-red-500',
					}),
					onOk: suppressOnOk ? undefined : () => {
						hideModal({ modalId });
						if (onOk) {
							onOk();
						}
					},
					includeCancel,
					canClose,
					customButtons: buttons ?? null,
					maxH: h,
					minH: 200,
					w,
					whichModal: 'alert',
					stackMode: 'push',
					showBackdrop: true,
				});
				return modalId;
			},
			onConfirm = (message, onYes, includeCancel = false, onNo) => {
				let modalId;
				modalId = showModal({
					testID: 'ConfirmModal',
					title: 'Confirm',
					body: getBody({
						icon: CircleQuestion,
						message,
					}),
					onCancel: () => hideModal({ modalId }),
					onYes: () => {
						hideModal({ modalId });
						onYes();
					},
					onNo: () => {
						hideModal({ modalId });
						if (onNo) {
							onNo();
						}
					},
					includeCancel,
					canClose: true,
					w: 400,
					minH: 200,
					whichModal: 'confirm',
					stackMode: 'push',
					showBackdrop: true,
				});
				return modalId;
			},
			onInfo = (message) => {
				let modalId;
				modalId = showModal({
					testID: 'InfoModal',
					title: 'Info',
					body: getBody({
						icon: CircleInfo,
						message,
					}),
					onOk: () => hideModal({ modalId }),
					canClose: true,
					w: 400,
					minH: 200,
					whichModal: 'info',
					stackMode: 'push',
					showBackdrop: true,
				});
				return modalId;
			};

		if (!showModal) {
			throw new Error('withAlert: showModal is not defined in props');
		}

		return <WrappedComponent
					{...withInjectedHocProps(incomingProps, {
						alert: onAlert,
						getAlertBody: getBody,
						confirm: onConfirm,
						hideAlert: hideModal,
						showInfo: onInfo,
					})}
					ref={ref}
				/>;
	});

	ComponentWithAlert[WITH_ALERT_MARKER] = true;
	return ComponentWithAlert;
}

export default function(WrappedComponent) {
	return withModal(withAlert(WrappedComponent));
}
