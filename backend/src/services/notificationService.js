// src/services/notificationService.js
const { supabaseAdmin } = require('../config/supabase');
const logger = require('../config/logger');

// In production: npm install firebase-admin
// const admin = require('firebase-admin');
// admin.initializeApp({ credential: admin.credential.cert(serviceAccount) });

const sendToUser = async (userId, { title, body, data = {} }) => {
  try {
    // 1. Get user's FCM token
    const { data: user } = await supabaseAdmin
      .from('users')
      .select('fcm_token, first_name')
      .eq('id', userId)
      .single();

    // 2. Send push notification via FCM
    if (user?.fcm_token) {
      // In production:
      // await admin.messaging().send({
      //   token: user.fcm_token,
      //   notification: { title, body },
      //   data: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])),
      //   android: { priority: 'high', notification: { sound: 'default' } },
      //   apns: { payload: { aps: { sound: 'default', badge: 1 } } },
      // });
      logger.debug('Push notification sent', { userId, title });
    }

    // 3. Save to notifications table (in-app notification center)
    await supabaseAdmin.from('notifications').insert({
      user_id: userId,
      type:    data.type || 'system',
      title,
      body,
      data,
    });

  } catch (err) {
    // Notifications should never fail a payment/ride operation
    logger.error('Notification failed', { userId, title, err: err.message });
  }
};

const sendToMultiple = async (userIds, notification) => {
  await Promise.allSettled(userIds.map(id => sendToUser(id, notification)));
};

module.exports = { sendToUser, sendToMultiple };
