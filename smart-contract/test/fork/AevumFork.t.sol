// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Test} from "forge-std/Test.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC20Metadata} from "@openzeppelin/contracts/token/ERC20/extensions/IERC20Metadata.sol";
import {MerchantRegistry} from "../../src/MerchantRegistry.sol";
import {PhilaePayRouter} from "../../src/PhilaePayRouter.sol";
import {MLDSAVerifier} from "../../src/accounts/MLDSAVerifier.sol";

contract AevumForkTest is Test {
    address private constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function test_fork_tusd8Metadata() public {
        string memory rpc = vm.envOr("AEVUM_RPC_URL", string(""));

        if (bytes(rpc).length == 0) return;

        vm.createSelectFork(rpc);

        IERC20Metadata token = IERC20Metadata(TUSD8);
        assertEq(token.decimals(), 6, "tUSD8 decimals");
        assertEq(token.symbol(), "tUSD8", "tUSD8 symbol");

        MerchantRegistry registry = new MerchantRegistry();
        MLDSAVerifier verifier = new MLDSAVerifier();
        PhilaePayRouter router = new PhilaePayRouter(IERC20(address(token)), registry, verifier);

        assertEq(address(router.asset()), TUSD8, "router asset");
        assertEq(address(router.registry()), address(registry), "router registry");
        assertEq(address(router.verifier()), address(verifier), "router verifier");
    }
}
