import { registerRootComponent } from 'expo';
import { AppRegistry } from 'react-native';
// Registers the background task before React mounts, so Android can run it with the app closed.
import { handleSmsReceived, SMS_RECEIVED_TASK } from './src/infrastructure/background/sms-watch-task';
import App from './src/presentation/App';

// Started by the native SMS receiver the moment a message arrives, so alerts do not wait for the periodic check.
AppRegistry.registerHeadlessTask(SMS_RECEIVED_TASK, () => handleSmsReceived);

registerRootComponent(App);
