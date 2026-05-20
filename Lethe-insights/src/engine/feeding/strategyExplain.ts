import { DEFAULT_TARGETS } from './strategy';

export function explainSession(session: any): string[] {
  const messages: string[] = [];

  const plannedStart = session?.start_first_meal_time;
  const actualStart = session?.actual_start_first_meal_time;
  if (
    typeof plannedStart === 'number' &&
    typeof actualStart === 'number' &&
    Math.abs(actualStart - plannedStart) > DEFAULT_TARGETS.startFirstMeal.toleranceMinutes
  ) {
    messages.push(
      actualStart > plannedStart
        ? 'Started first meal later than planned'
        : 'Started first meal earlier than planned',
    );
  }

  const plannedPause = session?.meal_pause_minutes;
  const actualPause = session?.actual_meal_pause_minutes;
  if (
    typeof plannedPause === 'number' &&
    typeof actualPause === 'number' &&
    Math.abs(actualPause - plannedPause) > DEFAULT_TARGETS.mealPause.toleranceMinutes
  ) {
    messages.push(
      actualPause > plannedPause
        ? 'Meal pause was longer than planned'
        : 'Meal pause was shorter than planned',
    );
  }

  const plannedMax = session?.max_feed_rate;
  const actualMax = session?.actual_max_feed_rate;
  if (
    typeof plannedMax === 'number' &&
    plannedMax > 0 &&
    typeof actualMax === 'number' &&
    Math.abs(actualMax - plannedMax) / plannedMax > DEFAULT_TARGETS.maxDose.tolerancePct
  ) {
    messages.push(
      actualMax > plannedMax
        ? 'Max feed rate was higher than planned'
        : 'Max feed rate was lower than planned',
    );
  }

  const plannedEnd = session?.end_feed_rate;
  const actualEnd = session?.actual_end_feed_rate;
  if (
    typeof plannedEnd === 'number' &&
    plannedEnd > 0 &&
    typeof actualEnd === 'number' &&
    Math.abs(actualEnd - plannedEnd) / plannedEnd > DEFAULT_TARGETS.endDose.tolerancePct
  ) {
    messages.push(
      actualEnd > plannedEnd
        ? 'End feed rate was higher than planned'
        : 'End feed rate was lower than planned',
    );
  }

  const plannedStop = session?.stop_last_meal_time;
  const actualStop = session?.actual_stop_last_meal_time;
  if (
    typeof plannedStop === 'number' &&
    typeof actualStop === 'number' &&
    Math.abs(actualStop - plannedStop) > DEFAULT_TARGETS.stopLastMeal.toleranceMinutes
  ) {
    messages.push(
      actualStop > plannedStop
        ? 'Stopped last meal later than planned'
        : 'Stopped last meal earlier than planned',
    );
  }

  const plannedDepth = session?.camera_depth_meters;
  const actualDepth = session?.actual_camera_depth_meters;
  if (
    typeof plannedDepth === 'number' &&
    plannedDepth > 0 &&
    typeof actualDepth === 'number' &&
    Math.abs(actualDepth - plannedDepth) / plannedDepth > DEFAULT_TARGETS.cameraDepth.tolerancePct
  ) {
    messages.push(
      actualDepth > plannedDepth
        ? 'Camera depth at meal end was deeper than planned'
        : 'Camera depth at meal end was shallower than planned',
    );
  }

  if (messages.length === 0) {
    return ['Execution matched the planned feeding strategy'];
  }

  return messages;
}
