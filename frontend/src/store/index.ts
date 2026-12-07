import { configureStore, type Reducer } from '@reduxjs/toolkit';
import facultyReducer from '../modules/faculty/slices/facultySlice';
import hodReducer from '../modules/hod/store/slices/hodSlice';
import studentReducer from '../modules/student/slices/studentSlice';
import { createRootReducer, subscribeReducerRegistry } from '../shared/store/reducerRegistry';

const baseReducers = {
  faculty: facultyReducer,
  hod: hodReducer,
  student: studentReducer,
};

export interface RootState {
  faculty: ReturnType<typeof facultyReducer>;
  hod: ReturnType<typeof hodReducer>;
  student: ReturnType<typeof studentReducer>;
}

export const store = configureStore({
  reducer: createRootReducer(baseReducers) as unknown as Reducer<RootState>,
});

subscribeReducerRegistry(() => {
  store.replaceReducer(createRootReducer(baseReducers) as unknown as Reducer<RootState>);
});

export type AppDispatch = typeof store.dispatch;
