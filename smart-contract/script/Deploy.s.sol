// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {Script} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {MerchantRegistry} from "../src/MerchantRegistry.sol";
import {PhilaePayRouter} from "../src/PhilaePayRouter.sol";
import {MLDSAVerifier} from "../src/accounts/MLDSAVerifier.sol";

contract Deploy is Script {
    address private constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external returns (MerchantRegistry registry, MLDSAVerifier verifier, PhilaePayRouter router) {
        uint256 deployerKey = vm.envUint("PRIVATE_KEY");

        vm.startBroadcast(deployerKey);
        registry = new MerchantRegistry();
        verifier = new MLDSAVerifier();
        router = new PhilaePayRouter(IERC20(TUSD8), registry, verifier);
        vm.stopBroadcast();
    }
}
