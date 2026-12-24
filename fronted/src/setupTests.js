// jest-dom adds custom jest matchers for asserting on DOM nodes.
// allows you to do things like:
// expect(element).toHaveTextContent(/react/i)
// learn more: https://github.com/testing-library/jest-dom
import '@testing-library/jest-dom';
import { TextEncoder, TextDecoder } from 'util';

// react-router v7 usa TextEncoder/TextDecoder tambien en el entorno de pruebas (jsdom).
global.TextEncoder = TextEncoder;
global.TextDecoder = TextDecoder;
