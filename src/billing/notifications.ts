import * as Notifications from 'expo-notifications';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import type { Access } from './products';
import type { ReminderStatus } from './purchase';
import { reminderDate } from './reminders';

const channelId = 'ket-renewals';
let queue: Promise<ReminderStatus> = Promise.resolve('inactive');

Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
});

async function reconcile(access: Access, requestPermission: boolean): Promise<ReminderStatus> {
  const planned = (await Notifications.getAllScheduledNotificationsAsync())
    .filter(({ content }) => content.data?.type === channelId);
  const clear = (except?: string) => Promise.all(planned.filter(({ identifier }) => identifier !== except)
    .map(({ identifier }) => Notifications.cancelScheduledNotificationAsync(identifier)));
  const date = reminderDate(access);
  if (!date) {
    await clear();
    return 'inactive';
  }
  if (Platform.OS === 'android') {
    await Notifications.setNotificationChannelAsync(channelId, { name: 'Plan renewals', importance: Notifications.AndroidImportance.DEFAULT });
  }
  const allowed = (permissions: Notifications.NotificationPermissionsStatus) =>
    permissions.granted || permissions.ios?.status === Notifications.IosAuthorizationStatus.PROVISIONAL;
  const permissions = await Notifications.getPermissionsAsync();
  if (!allowed(permissions) && (!requestPermission || !permissions.canAskAgain ||
    !allowed(await Notifications.requestPermissionsAsync()))) return 'unavailable';

  const renewsAt = access.plan!.renewsAt;
  const kept = planned.find(({ content }) => content.data?.renewsAt === renewsAt);
  const late = date.getTime() <= Date.now();
  if (!kept && (!late || await AsyncStorage.getItem(channelId) !== renewsAt)) {
    await Notifications.scheduleNotificationAsync({
      content: { title: 'KET plan renewal', body: 'Your plan renews soon. Open Profile to manage or cancel it.', data: { type: channelId, renewsAt } },
      trigger: late ? null : { type: Notifications.SchedulableTriggerInputTypes.DATE, date, channelId },
    });
    await AsyncStorage.setItem(channelId, renewsAt!);
  }
  await clear(kept?.identifier);
  return 'scheduled';
}

export function renewalReminder(access: Access, requestPermission = false) {
  queue = queue.then(() => reconcile(access, requestPermission)).catch(() => 'unavailable');
  return queue;
}
