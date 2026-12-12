import {describe,it,expect} from "vitest";
import {safeHttpUrl} from "./safeUrl";
describe("Source URL safety",()=>{it("allows only absolute noncredential HTTP(S)",()=>{expect(safeHttpUrl("https://example.org/report")).toBe("https://example.org/report");for(const value of ["javascript:alert(1)","data:text/html,a","//example.org","https://u:p@example.org","",null])expect(safeHttpUrl(value)).toBeUndefined();});});
