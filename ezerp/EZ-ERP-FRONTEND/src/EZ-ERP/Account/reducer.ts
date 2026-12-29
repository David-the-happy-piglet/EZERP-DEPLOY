import { createSlice } from "@reduxjs/toolkit";
export interface SessionUser {
    id: string;
    username: string;
    firstName: string;
    lastName: string;
    role: string;
}
const initialState = {
    currentUser: null as SessionUser | null,
    checked: false,
};
const accountSlice = createSlice({
    name: "account",
    initialState,
    reducers: {
        setCurrentUser: (state, action) => {
            state.currentUser = action.payload;
            state.checked = true;
        },
    },
});
export const { setCurrentUser } = accountSlice.actions;
export default accountSlice.reducer;

export const isAdmin = (currentUser: any) => currentUser?.role === "ADMIN";
